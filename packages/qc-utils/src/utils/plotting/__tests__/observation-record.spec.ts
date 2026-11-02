import { beforeEach, describe, expect, it, vi } from 'vitest';

// Worker mocks must be registered before `observation-record` is imported so
// the `?worker&inline` constructors resolve to the in-process shims.
vi.mock('../delete-data.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockDeleteDataWorker })));
vi.mock('../fill-gaps.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockFillGapsWorker })));
vi.mock('../interpolate.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockInterpolateWorker })));
vi.mock('../drift-correction.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockDriftCorrectionWorker })));
vi.mock('../add-data.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockAddDataWorker })));
vi.mock('../shift-datetimes.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockShiftDatetimesWorker })));
vi.mock('../find-gaps.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockFindGapsWorker })));
vi.mock('../persistence.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockPersistenceWorker })));
vi.mock('../change.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockChangeWorker })));
vi.mock('../rate-of-change.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockRateOfChangeWorker })));
vi.mock('../value-threshold.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockValueThresholdWorker })));
vi.mock('../change-values.worker?worker&inline', () => import('./workerMocks').then(m => ({ default: m.MockChangeValuesWorker })));

import { mockDatastream } from './mock';
import {
  ObservationRecord,
  INCREASE_AMOUNT,
  HistoryPreviewError,
} from '../observation-record';
import { serializeHistory } from '../history';
import {
  EnumEditOperations,
  EnumFilterOperations,
  FilterOperation,
  Operator,
  TimeUnit,
} from '@/types';

/** Returns `amount` distinct sorted integers in [min, max]. */
function distinctSortedInts(amount: number, min: number, max: number): number[] {
  const rangeSize = max - min + 1;
  if (amount > rangeSize) {
    throw new Error(`Not enough distinct numbers between ${min} and ${max}`);
  }
  const result = new Set<number>();
  while (result.size < amount) {
    result.add(Math.floor(Math.random() * rangeSize) + min);
  }
  return [...result].sort((a, b) => a - b);
}

const mockRawData = {
  datetimes: mockDatastream.phenomenon_time.map((s) => new Date(s).getTime()),
  dataValues: mockDatastream.result,
};

/** Build a regular-grid dataset with y = y0 + i*step, 15-minute spacing. */
function buildUniformData(
  size: number,
  y0 = 0,
  step = 1,
  startMs = Date.UTC(2023, 0, 1),
  spacingMs = 15 * 60 * 1000,
) {
  const datetimes = new Array<number>(size);
  const dataValues = new Array<number>(size);
  for (let i = 0; i < size; i++) {
    datetimes[i] = startMs + i * spacingMs;
    dataValues[i] = y0 + i * step;
  }
  return { datetimes, dataValues, startMs, spacingMs };
}

describe('ObservationRecord', () => {
  describe('constructor & loadData', () => {
    it('loads raw data into typed arrays', async () => {
      const rec = new ObservationRecord(mockRawData);
      await rec.reload();

      expect(rec.dataX.length).toBe(mockRawData.datetimes.length);
      expect(rec.dataY.length).toBe(mockRawData.dataValues.length);
      expect(rec.dataX[0]).toBe(mockRawData.datetimes[0]);
      expect(rec.dataY[0]).toBeCloseTo(mockRawData.dataValues[0], 3);
      expect(rec.isLoading).toBe(false);
      expect(rec.loadingTime).not.toBeNull();
      expect(rec.history).toEqual([]);
    });

    it('returns early when dataArrays is falsy', async () => {
      const rec = new ObservationRecord(mockRawData);
      await rec.reload();
      await rec.loadData(undefined as any);
      // Raw data remains intact
      expect(rec.dataX.length).toBe(mockRawData.datetimes.length);
    });

    it('holds no points when loaded with none', async () => {
      const rec = new ObservationRecord({ datetimes: [], dataValues: [] });
      await rec.reload();

      expect(rec.dataX.length).toBe(0);
      expect(rec.dataY.length).toBe(0);
    });

    it('grows the shared buffer when raw data exceeds INCREASE_AMOUNT', async () => {
      const big = buildUniformData(INCREASE_AMOUNT + 1234);
      const rec = new ObservationRecord({
        datetimes: big.datetimes,
        dataValues: big.dataValues,
      });
      await rec.reload();

      expect(rec.dataX.length).toBe(big.datetimes.length);
      expect(rec.dataX[rec.dataX.length - 1]).toBe(big.datetimes[big.datetimes.length - 1]);
    });
  });

  describe('revision', () => {
    const make = async () => {
      const rec = new ObservationRecord(buildUniformData(10));
      await rec.reload();
      return rec;
    };

    it('changes when an edit runs and when the data is reloaded', async () => {
      const rec = await make();
      const loaded = rec.revision;
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [1]],
        [EnumEditOperations.CHANGE_VALUES, Operator.ADD, 1],
      ]);
      const edited = rec.revision;
      expect(edited).not.toBe(loaded);
      await rec.reload();
      expect(rec.revision).not.toBe(edited);
    });

    it('changes on undo and redo', async () => {
      const rec = await make();
      await rec.dispatch(EnumEditOperations.ADD_POINTS, [[rec.dataX[0] + 1, 5]]);
      const before = rec.revision;
      await rec.undo();
      const undone = rec.revision;
      expect(undone).not.toBe(before);
      await rec.redo();
      expect(rec.revision).not.toBe(undone);
    });

    it('stays put for selections and filters', async () => {
      const rec = await make();
      const before = rec.revision;
      await rec.dispatch(EnumFilterOperations.SELECTION, [1, 2]);
      await rec.dispatch(EnumFilterOperations.FIND_GAPS, 1, TimeUnit.HOUR);
      expect(rec.revision).toBe(before);
    });
  });

  describe('no-data values', () => {
    const ND = -9999;
    const hour = 60 * 60 * 1000;
    const times = (n: number) => Array.from({ length: n }, (_, i) => i * hour);
    const make = async (dataValues: number[], noDataValue: number | null = ND) => {
      const rec = new ObservationRecord(
        { datetimes: times(dataValues.length), dataValues },
        { noDataValue },
      );
      await rec.reload();
      return rec;
    };
    const all = (n: number) => Array.from({ length: n }, (_, i) => i);

    it('arithmetic changes skip no-data points', async () => {
      const rec = await make([10, ND, 30]);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, all(3)],
        [EnumEditOperations.CHANGE_VALUES, Operator.ADD, 1],
      ]);
      expect(Array.from(rec.dataY)).toEqual([11, ND, 31]);
    });

    it('setting a value replaces a no-data point', async () => {
      const rec = await make([10, ND, 30]);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [1]],
        [EnumEditOperations.CHANGE_VALUES, Operator.ASSIGN, 20],
      ]);
      expect(Array.from(rec.dataY)).toEqual([10, 20, 30]);
    });

    it('treats the value as data when the record has no no-data value', async () => {
      const rec = await make([10, ND], null);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, all(2)],
        [EnumEditOperations.CHANGE_VALUES, Operator.ADD, 1],
      ]);
      expect(Array.from(rec.dataY)).toEqual([11, ND + 1]);
    });

    it('drift correction skips no-data points but keeps the ramp', async () => {
      const rec = await make([10, ND, 30, 40, ND, 60]);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, all(6)],
        [EnumEditOperations.DRIFT_CORRECTION, 5],
      ]);
      expect(Array.from(rec.dataY)).toEqual([10, ND, 32, 43, ND, 65]);
    });

    it('interpolation anchors on the nearest real values outside the selection', async () => {
      const rec = await make([10, ND, 0, 0, ND, 60]);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [2, 3]],
        [EnumEditOperations.INTERPOLATE],
      ]);
      expect(Array.from(rec.dataY)).toEqual([10, ND, 30, 40, ND, 60]);
    });

    it('interpolation fills a selected no-data point', async () => {
      const rec = await make([10, ND, 30]);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [1]],
        [EnumEditOperations.INTERPOLATE],
      ]);
      expect(Array.from(rec.dataY)).toEqual([10, 20, 30]);
    });

    it('interpolation does not anchor on another selected group', async () => {
      const rec = await make([0, 999, ND, 999, 40]);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [1, 3]],
        [EnumEditOperations.INTERPOLATE],
      ]);
      expect(Array.from(rec.dataY)).toEqual([0, 10, ND, 30, 40]);
    });

    it('interpolation with one anchor fills flat from it', async () => {
      const rec = await make([999, 999, 10, ND]);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0, 1]],
        [EnumEditOperations.INTERPOLATE],
      ]);
      expect(Array.from(rec.dataY)).toEqual([10, 10, 10, ND]);
    });

    it('interpolation without any anchor leaves the group alone', async () => {
      const rec = await make([999, 999, ND]);
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0, 1]],
        [EnumEditOperations.INTERPOLATE],
      ]);
      expect(Array.from(rec.dataY)).toEqual([999, 999, ND]);
    });

    it('fill gaps uses the fill value when a gap edge is no-data', async () => {
      const rec = new ObservationRecord(
        { datetimes: [0, 3 * hour, 4 * hour, 7 * hour], dataValues: [10, ND, 40, 70] },
        { noDataValue: ND },
      );
      await rec.reload();
      await rec.dispatch(
        EnumEditOperations.FILL_GAPS,
        [90, TimeUnit.MINUTE],
        [1, TimeUnit.HOUR],
        true,
        ND,
      );
      expect(Array.from(rec.dataY)).toEqual([10, ND, ND, ND, 40, 50, 60, 70]);
    });
  });

  describe('value precision', () => {
    // None of these survive a round trip through 32-bit floats.
    const values = [12.34, 0.1, 1234567.891, -9999.99];
    const times = values.map((_, i) => Date.UTC(2025, 0, 1, i));
    let rec: ObservationRecord;
    beforeEach(async () => {
      rec = new ObservationRecord({ datetimes: times, dataValues: values });
      await rec.reload();
    });

    it('keeps loaded values exact', () => {
      expect(Array.from(rec.dataY)).toEqual(values);
    });

    it('keeps unedited values exact through edits that reallocate', async () => {
      await rec.dispatch(EnumEditOperations.ADD_POINTS, [[times[0]! + 1, 5.55]]);
      expect(Array.from(rec.dataY)).toEqual([12.34, 5.55, 0.1, 1234567.891, -9999.99]);

      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [1]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      expect(Array.from(rec.dataY)).toEqual(values);
    });

    it('computes edited values in double precision', async () => {
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0]],
        [EnumEditOperations.CHANGE_VALUES, Operator.ADD, 0.1],
      ]);
      expect(Array.from(rec.dataY)).toEqual([12.34 + 0.1, 0.1, 1234567.891, -9999.99]);
    });
  });

  describe('beginTime / endTime', () => {
    it('reflects the first and last datetime', async () => {
      const rec = new ObservationRecord(mockRawData);
      await rec.reload();
      expect(rec.beginTime?.getTime()).toBe(mockRawData.datetimes[0]);
      expect(rec.endTime?.getTime()).toBe(
        mockRawData.datetimes[mockRawData.datetimes.length - 1],
      );
    });

    it('returns null on an empty dataset', async () => {
      const rec = new ObservationRecord({ datetimes: [], dataValues: [] });
      await rec.reload();
      expect(rec.beginTime).toBeNull();
      expect(rec.endTime).toBeNull();
    });
  });

  describe('applyWindow', () => {
    const grid = buildUniformData(10); // 10 points, ascending
    const t = (i: number) => grid.datetimes[i]!;
    const makeRec = () =>
      new ObservationRecord({
        datetimes: grid.datetimes,
        dataValues: grid.dataValues,
      });

    it('materializes only the window into dataset.source; rawData stays full', async () => {
      const rec = makeRec();
      await rec.reload();
      await rec.applyWindow(t(3), t(6)); // inclusive → points 3..6
      expect(rec.dataX.length).toBe(4);
      expect(rec.dataX[0]).toBe(t(3));
      expect(rec.dataX[rec.dataX.length - 1]).toBe(t(6));
      expect(rec.rawData.datetimes.length).toBe(10);
    });

    it('re-widens back to the full range from rawData', async () => {
      const rec = makeRec();
      await rec.applyWindow(t(3), t(6));
      expect(rec.dataX.length).toBe(4);
      await rec.applyWindow(t(0), t(9));
      expect(rec.dataX.length).toBe(10);
    });

    it('clears history on a window change', async () => {
      const rec = makeRec();
      await rec.reload();
      await rec.dispatch(EnumEditOperations.ADD_POINTS, [[t(1) + 1, 5]]);
      expect(rec.history.length).toBe(1);
      await rec.applyWindow(t(2), t(8));
      expect(rec.history).toEqual([]);
    });

    it('is a no-op when the window is unchanged (keeps edits + history)', async () => {
      const rec = makeRec();
      await rec.applyWindow(t(2), t(8));
      await rec.dispatch(EnumEditOperations.ADD_POINTS, [[t(3) + 1, 5]]);
      const lenAfterEdit = rec.dataX.length;
      const histLen = rec.history.length;
      await rec.applyWindow(t(2), t(8)); // same window
      expect(rec.dataX.length).toBe(lenAfterEdit);
      expect(rec.history.length).toBe(histLen);
    });

    it('re-materializes an unchanged window over new rawData', async () => {
      const rec = makeRec();
      await rec.applyWindow(t(0), t(9));
      const full = {
        datetimes: Float64Array.from(grid.datetimes),
        dataValues: Float64Array.from(grid.dataValues),
      };
      const gapped = {
        datetimes: full.datetimes.filter((_, i) => i < 3 || i > 6),
        dataValues: full.dataValues.filter((_, i) => i < 3 || i > 6),
      };
      await rec.applyWindow(t(0), t(9), gapped);
      expect(rec.dataX.length).toBe(6);
      await rec.applyWindow(t(0), t(9), full);
      expect(rec.dataX.length).toBe(10);
      expect(rec.rawData).toBe(full);
    });

    it('reload() restores the windowed baseline, not the full series', async () => {
      const rec = makeRec();
      await rec.applyWindow(t(4), t(7)); // 4 points
      await rec.dispatch(EnumEditOperations.ADD_POINTS, [[t(5) + 1, 5]]);
      expect(rec.dataX.length).toBe(5);
      await rec.reload();
      expect(rec.dataX.length).toBe(4);
    });

    it('yields an empty dataset when no points fall in the window', async () => {
      const rec = makeRec();
      await rec.applyWindow(t(9) + 1, t(9) + 1000);
      expect(rec.dataX.length).toBe(0);
    });
  });

  describe('edit operations', () => {
    let rec: ObservationRecord;
    beforeEach(async () => {
      rec = new ObservationRecord(mockRawData);
      await rec.reload();
    });

    it('ADD_POINTS inserts points in sorted order and grows length', async () => {
      const toAdd = 100;
      const originalLength = rec.dataX.length;
      const randomDatetimes = distinctSortedInts(
        toAdd,
        mockRawData.datetimes[0],
        mockRawData.datetimes[mockRawData.datetimes.length - 1],
      );
      const dataPointsToAdd: [number, number][] = randomDatetimes.map((dt) => [
        dt,
        +(Math.random() * 10).toFixed(3),
      ]);

      await rec.dispatch(EnumEditOperations.ADD_POINTS, dataPointsToAdd);

      expect(rec.dataX.length).toBe(originalLength + toAdd);
      // Datetimes remain sorted ascending
      for (let i = 1; i < rec.dataX.length; i++) {
        expect(rec.dataX[i]).toBeGreaterThanOrEqual(rec.dataX[i - 1]);
      }
      expect(rec.history[rec.history.length - 1].method).toBe(
        EnumEditOperations.ADD_POINTS,
      );
    });

    it('ADD_POINTS is a no-op when insertions are empty', async () => {
      const originalLength = rec.dataX.length;
      await rec.dispatch(EnumEditOperations.ADD_POINTS, []);
      expect(rec.dataX.length).toBe(originalLength);
    });

    it('DELETE_POINTS removes selected indexes and shrinks length', async () => {
      const toDelete = 100;
      const originalLength = rec.dataX.length;
      const indexes = distinctSortedInts(toDelete, 0, originalLength - 1);
      const keptX = Array.from(rec.dataX).filter((_, i) => !indexes.includes(i));

      // Seed the selection then delete (the dispatch wrapper reads
      // indices off the preceding SELECTION).
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, indexes],
        [EnumEditOperations.DELETE_POINTS],
      ]);

      expect(rec.dataX.length).toBe(originalLength - toDelete);
      expect(rec.dataX[0]).toBe(keptX[0]);
      expect(rec.dataX[rec.dataX.length - 1]).toBe(keptX[keptX.length - 1]);
    });

    describe('DELETE_POINTS with indices that are not all points', () => {
      const small = async (n: number) => {
        const r = new ObservationRecord({
          datetimes: Array.from({ length: n }, (_, i) => i + 1),
          dataValues: Array.from({ length: n }, (_, i) => (i + 1) * 10),
        });
        await r.reload();
        return r;
      };
      const deleteAt = (r: ObservationRecord, indices: number[]) =>
        r.dispatch([
          [EnumFilterOperations.SELECTION, indices],
          [EnumEditOperations.DELETE_POINTS],
        ]);

      it('leaves an empty record empty', async () => {
        const r = await small(0);
        await deleteAt(r, [1, 2, 3]);
        expect(r.dataX.length).toBe(0);
        expect(r.dataY.length).toBe(0);
      });

      it('skips indices past the end', async () => {
        const r = await small(5);
        await deleteAt(r, [3, 4, 7, 9]);
        expect(Array.from(r.dataX)).toEqual([1, 2, 3]);
        expect(Array.from(r.dataY)).toEqual([10, 20, 30]);
      });

      it('deletes a repeated index once', async () => {
        const r = await small(5);
        await deleteAt(r, [1, 1, 2]);
        expect(Array.from(r.dataX)).toEqual([1, 4, 5]);
      });

      it('deletes indices given out of order', async () => {
        const r = await small(5);
        await deleteAt(r, [3, 0]);
        expect(Array.from(r.dataX)).toEqual([2, 3, 5]);
      });
    });

    it('CHANGE_VALUES applies operator to the prior SELECTION indexes', async () => {
      const indexes = distinctSortedInts(25, 0, rec.dataX.length - 1);
      const originalY = indexes.map((i) => rec.dataY[i]);

      // Seed the selection first, then change values on that selection.
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, indexes],
        [EnumEditOperations.CHANGE_VALUES, Operator.ADD, 2],
      ]);

      const after = indexes.map((i) => +rec.dataY[i].toFixed(3));
      const expected = originalY.map((v) => +(v + 2).toFixed(3));
      expect(after).toEqual(expected);
    });

    it('CHANGE_VALUES supports SUB / MULT / DIV / ASSIGN operators', async () => {
      const idx = [5, 10, 15];
      const base = idx.map((i) => rec.dataY[i]);

      await rec.dispatch([
        [EnumFilterOperations.SELECTION, idx],
        [EnumEditOperations.CHANGE_VALUES, Operator.MULT, 2],
      ]);
      idx.forEach((i, k) =>
        expect(+rec.dataY[i].toFixed(3)).toBe(+(base[k] * 2).toFixed(3)),
      );

      await rec.reload();
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, idx],
        [EnumEditOperations.CHANGE_VALUES, Operator.SUB, 1.5],
      ]);
      idx.forEach((i, k) =>
        expect(+rec.dataY[i].toFixed(3)).toBe(+(base[k] - 1.5).toFixed(3)),
      );

      await rec.reload();
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, idx],
        [EnumEditOperations.CHANGE_VALUES, Operator.DIV, 2],
      ]);
      idx.forEach((i, k) =>
        expect(+rec.dataY[i].toFixed(3)).toBe(+(base[k] / 2).toFixed(3)),
      );

      await rec.reload();
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, idx],
        [EnumEditOperations.CHANGE_VALUES, Operator.ASSIGN, 42],
      ]);
      idx.forEach((i) => expect(rec.dataY[i]).toBe(42));
    });

    it('CHANGE_VALUES fails on a value that is not a finite number or a divide by zero', async () => {
      const idx = [5, 10, 15];
      const beforeY = Array.from(rec.dataY);
      for (const [operator, value] of [
        [Operator.ASSIGN, NaN],
        [Operator.ADD, Infinity],
        [Operator.MULT, -Infinity],
        [Operator.DIV, 0],
      ] as const) {
        await rec.dispatch([
          [EnumFilterOperations.SELECTION, idx],
          [EnumEditOperations.CHANGE_VALUES, operator, value],
        ]);
        expect(rec.history[rec.history.length - 1].execution.status).toBe('failed');
      }
      expect(Array.from(rec.dataY)).toEqual(beforeY);
    });

    it('CHANGE_VALUES returns early when no selection is present', async () => {
      const beforeY = Array.from(rec.dataY);
      await rec.dispatch(EnumEditOperations.CHANGE_VALUES, Operator.ADD, 5);
      expect(Array.from(rec.dataY)).toEqual(beforeY);
    });

    it('INTERPOLATE linearly fills y between anchors', async () => {
      const uniform = buildUniformData(20, 0, 10); // y = 0, 10, 20, ..., 190
      const local = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await local.reload();

      // Overwrite the middle span so we can check interpolation recovers a line
      local.dataY[5] = 999;
      local.dataY[6] = 999;
      local.dataY[7] = 999;

      await local.dispatch([
        [EnumFilterOperations.SELECTION, [5, 6, 7]],
        [EnumEditOperations.INTERPOLATE],
      ]);

      // Anchors are indexes 4 (y=40) and 8 (y=80). Interpolation at uniformly-spaced x
      // gives y = 50, 60, 70.
      expect(+local.dataY[5].toFixed(3)).toBe(50);
      expect(+local.dataY[6].toFixed(3)).toBe(60);
      expect(+local.dataY[7].toFixed(3)).toBe(70);
    });

    it('INTERPOLATE is a no-op when no preceding selection', async () => {
      const uniform = buildUniformData(10, 0, 10);
      const local = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await local.reload();
      const before = Array.from(local.dataY);
      // No SELECTION dispatched first → wrapper bails.
      await local.dispatch(EnumEditOperations.INTERPOLATE);
      expect(Array.from(local.dataY)).toEqual(before);
    });

    it('DRIFT_CORRECTION applies linear drift over [start, end]', async () => {
      const uniform = buildUniformData(10, 0, 10); // y = 0..90
      const local = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await local.reload();

      // Drift value = 18 over indexes [0, 9] →
      // y += 18 * (x - x0) / (x9 - x0), so y[9] gets the full 18.
      const baseY = Array.from(local.dataY);
      // Build a selection covering [0..9] consecutively so the
      // wrapper's `_getConsecutiveGroups` collapses it back into one
      // [start, end, value] range.
      const sel: number[] = [];
      for (let i = 0; i <= 9; i++) sel.push(i);
      await local.dispatch([
        [EnumFilterOperations.SELECTION, sel],
        [EnumEditOperations.DRIFT_CORRECTION, 18],
      ]);

      expect(+local.dataY[0].toFixed(3)).toBe(+baseY[0].toFixed(3));
      expect(+local.dataY[9].toFixed(3)).toBe(+(baseY[9] + 18).toFixed(3));
      expect(+local.dataY[5].toFixed(3)).toBe(+(baseY[5] + 10).toFixed(3));
      expect(+local.dataY[8].toFixed(3)).toBe(+(baseY[8] + 16).toFixed(3));
    });

    it('DRIFT_CORRECTION is a no-op for empty or degenerate ranges', async () => {
      const uniform = buildUniformData(10, 0, 10);
      const local = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await local.reload();
      const before = Array.from(local.dataY);

      // No preceding SELECTION → wrapper bails.
      await local.dispatch(EnumEditOperations.DRIFT_CORRECTION, 10);
      expect(Array.from(local.dataY)).toEqual(before);

      // Single-point selection → group is [5], end <= start → internal handler skips.
      await local.dispatch([
        [EnumFilterOperations.SELECTION, [5]],
        [EnumEditOperations.DRIFT_CORRECTION, 10],
      ]);
      expect(Array.from(local.dataY)).toEqual(before);
    });

    it('SHIFT_DATETIMES offsets selected points by a TimeUnit amount', async () => {
      const uniform = buildUniformData(10, 0, 10);
      const local = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await local.reload();

      // Shift the last 3 points by +1 hour. Since grid is 15 min, this moves them
      // past later (nonexistent) positions but doesn't change count.
      const originalLen = local.dataX.length;
      await local.dispatch([
        [EnumFilterOperations.SELECTION, [7, 8, 9]],
        [EnumEditOperations.SHIFT_DATETIMES, 1, TimeUnit.HOUR, 'UTC'],
      ]);
      expect(local.dataX.length).toBe(originalLen);
      // Datetimes still sorted
      for (let i = 1; i < local.dataX.length; i++) {
        expect(local.dataX[i]).toBeGreaterThanOrEqual(local.dataX[i - 1]);
      }
    });

    it('SHIFT_DATETIMES is a no-op when no preceding selection', async () => {
      const uniform = buildUniformData(5, 0, 10);
      const local = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await local.reload();
      const before = Array.from(local.dataX);
      // No SELECTION dispatched first → wrapper bails.
      await local.dispatch(EnumEditOperations.SHIFT_DATETIMES, 1, TimeUnit.HOUR, 'UTC');
      expect(Array.from(local.dataX)).toEqual(before);
    });

    it('SHIFT_DATETIMES fails without a known zone or with a fractional month', async () => {
      const uniform = buildUniformData(5, 0, 10);
      const local = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await local.reload();
      const before = Array.from(local.dataX);
      for (const [amount, unit, zone] of [
        [1, TimeUnit.MONTH, 'Mars/Olympus'],
        [1, TimeUnit.HOUR, undefined],
        [0.5, TimeUnit.MONTH, 'UTC'],
      ] as const) {
        await local.dispatch([
          [EnumFilterOperations.SELECTION, [1, 2]],
          [EnumEditOperations.SHIFT_DATETIMES, amount, unit, zone],
        ]);
        expect(local.history[local.history.length - 1].execution.status).toBe('failed');
      }
      expect(Array.from(local.dataX)).toEqual(before);
    });

    describe('duplicate timestamps', () => {
      const QUARTER = 15 * 60 * 1000;
      const fresh = async () => {
        const local = new ObservationRecord(buildUniformData(5));
        await local.reload();
        return local;
      };
      const lastStatus = (r: ObservationRecord) =>
        r.history[r.history.length - 1].execution.status;

      it('ADD_POINTS fails when a point lands on an existing timestamp', async () => {
        const local = await fresh();
        const before = Array.from(local.dataX);
        await local.dispatch(EnumEditOperations.ADD_POINTS, [[local.dataX[2], 7]]);
        expect(lastStatus(local)).toBe('failed');
        expect(Array.from(local.dataX)).toEqual(before);
      });

      it('ADD_POINTS fails when two new points share a timestamp', async () => {
        const local = await fresh();
        const t = local.dataX[4] + QUARTER;
        await local.dispatch(EnumEditOperations.ADD_POINTS, [[t, 1], [t, 2]]);
        expect(lastStatus(local)).toBe('failed');
        expect(local.dataX.length).toBe(5);
      });

      it('SHIFT_DATETIMES fails when a point lands on one that did not move', async () => {
        const local = await fresh();
        const before = Array.from(local.dataX);
        const beforeY = Array.from(local.dataY);
        await local.dispatch([
          [EnumFilterOperations.SELECTION, [1, 2]],
          [EnumEditOperations.SHIFT_DATETIMES, 15, TimeUnit.MINUTE, 'UTC'],
        ]);
        expect(lastStatus(local)).toBe('failed');
        expect(Array.from(local.dataX)).toEqual(before);
        expect(Array.from(local.dataY)).toEqual(beforeY);
      });

      it('SHIFT_DATETIMES lets points move into slots other selected points leave', async () => {
        const local = await fresh();
        await local.dispatch([
          [EnumFilterOperations.SELECTION, [2, 3, 4]],
          [EnumEditOperations.SHIFT_DATETIMES, 15, TimeUnit.MINUTE, 'UTC'],
        ]);
        expect(lastStatus(local)).toBe('success');
        expect(local.dataX.length).toBe(5);
      });

      it('findTimeCollision names the first taken timestamp', async () => {
        const local = await fresh();
        const free = local.dataX[4] + QUARTER;
        expect(local.findTimeCollision([free])).toBeNull();
        expect(local.findTimeCollision([free, local.dataX[1]])).toBe(local.dataX[1]);
        expect(local.findTimeCollision([free, free])).toBe(free);
        // A point the edit removes frees its timestamp.
        expect(local.findTimeCollision([local.dataX[1]], [1])).toBeNull();
      });

      it('findShiftCollision checks a shift before it runs', async () => {
        const local = await fresh();
        expect(
          local.findShiftCollision([1, 2], 15, TimeUnit.MINUTE, 'UTC'),
        ).toBe(local.dataX[3]);
        expect(
          local.findShiftCollision([2, 3, 4], 15, TimeUnit.MINUTE, 'UTC'),
        ).toBeNull();
      });
    });

    it('FILL_GAPS inserts points in detected gaps (with interpolation)', async () => {
      // Build a dataset with a single 4-hour gap in an otherwise 15-min grid.
      const spacingMs = 15 * 60 * 1000;
      const startMs = Date.UTC(2023, 0, 1);
      const datetimes: number[] = [];
      const dataValues: number[] = [];
      for (let i = 0; i < 5; i++) {
        datetimes.push(startMs + i * spacingMs);
        dataValues.push(i * 10);
      }
      // Gap: jump ~4 hours forward
      const gapStart = datetimes[datetimes.length - 1];
      const resumeAt = gapStart + 4 * 60 * 60 * 1000; // +4h
      datetimes.push(resumeAt);
      dataValues.push(1000);
      for (let i = 1; i < 5; i++) {
        datetimes.push(resumeAt + i * spacingMs);
        dataValues.push(1000 + i * 10);
      }

      const local = new ObservationRecord({ datetimes, dataValues });
      await local.reload();
      const originalLen = local.dataX.length;

      // Gap threshold: > 30 minutes. Fill at 1 hour intervals, interpolate values.
      await local.dispatch(
        EnumEditOperations.FILL_GAPS,
        [30, TimeUnit.MINUTE],
        [1, TimeUnit.HOUR],
        true,
        -9999,
      );

      expect(local.dataX.length).toBeGreaterThan(originalLen);
      // Monotonic datetimes after fill
      for (let i = 1; i < local.dataX.length; i++) {
        expect(local.dataX[i]).toBeGreaterThanOrEqual(local.dataX[i - 1]);
      }
    });

    it('FILL_GAPS fails on a fill cadence that is not above zero', async () => {
      const startMs = Date.UTC(2023, 0, 1);
      const local = new ObservationRecord({
        datetimes: [startMs, startMs + 4 * 60 * 60 * 1000],
        dataValues: [1, 2],
      });
      await local.reload();
      for (const amount of [0, -1, NaN]) {
        await local.dispatch(
          EnumEditOperations.FILL_GAPS,
          [30, TimeUnit.MINUTE],
          [amount, TimeUnit.MINUTE],
          true,
          -9999,
        );
        expect(local.history[local.history.length - 1].execution.status).toBe('failed');
      }
      expect(local.dataX.length).toBe(2);
    });

    it('FILL_GAPS is a no-op when no gap exceeds the threshold', async () => {
      const uniform = buildUniformData(20, 0, 10); // 15-min spacing
      const local = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await local.reload();
      const before = local.dataX.length;
      await local.dispatch(
        EnumEditOperations.FILL_GAPS,
        [1, TimeUnit.HOUR],
        [15, TimeUnit.MINUTE],
        false,
        -9999,
      );
      expect(local.dataX.length).toBe(before);
    });
  });

  describe('filter operations', () => {
    let rec: ObservationRecord;
    beforeEach(async () => {
      const uniform = buildUniformData(20, 0, 10); // y = 0..190
      rec = new ObservationRecord({
        datetimes: uniform.datetimes,
        dataValues: uniform.dataValues,
      });
      await rec.reload();
    });

    it('VALUE_THRESHOLD selects points matching the filter map', async () => {
      const selection = await rec.dispatch(EnumFilterOperations.VALUE_THRESHOLD, { filters: [{ operator: FilterOperation.GTE, value: 100 }], match: 'any' });
      expect(selection).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    });

    it('VALUE_THRESHOLD returns [] for an empty filter map', async () => {
      const selection = await rec.dispatch(
        EnumFilterOperations.VALUE_THRESHOLD,
        { filters: [], match: 'any' },
      );
      expect(selection).toEqual([]);
    });

    it('VALUE_THRESHOLD with match "all" combines not-equal with a bound', async () => {
      const selection = await rec.dispatch(EnumFilterOperations.VALUE_THRESHOLD, {
        filters: [
          { operator: FilterOperation.LT, value: 50 },
          { operator: FilterOperation.NE, value: 20 },
          { operator: FilterOperation.NE, value: 30 },
        ],
        match: 'all',
      });
      expect(selection).toEqual([0, 1, 4]);
    });

    it('VALUE_THRESHOLD with match "any" keeps the union', async () => {
      const selection = await rec.dispatch(EnumFilterOperations.VALUE_THRESHOLD, {
        filters: [
          { operator: FilterOperation.LT, value: 20 },
          { operator: FilterOperation.GT, value: 170 },
        ],
        match: 'any',
      });
      expect(selection).toEqual([0, 1, 18, 19]);
    });

    it.each([
      [{ 'Greater than': 5 }],
      [{ filters: [], match: 'some' }],
      [{ filters: [{ operator: 'Bogus', value: 1 }], match: 'any' }],
    ])('VALUE_THRESHOLD marks malformed arguments %j as failed', async (args) => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      const selection = await rec.dispatchFilter(EnumFilterOperations.VALUE_THRESHOLD, args);
      log.mockRestore();
      expect(selection).toEqual([]);
      expect(rec.history[rec.history.length - 1].execution.status).toBe('failed');
    });

    it('CHANGE selects points whose Δy matches the comparator', async () => {
      // Uniform step = 10 → every Δ equals 10.
      const selection = await rec.dispatch(
        EnumFilterOperations.CHANGE,
        FilterOperation.GTE,
        10,
      );
      expect(selection.length).toBe(rec.dataY.length - 1);
      expect(selection[0]).toBe(1);
    });

    it('CHANGE returns [] for datasets shorter than 2', async () => {
      const tiny = new ObservationRecord({ datetimes: [0], dataValues: [0] });
      await tiny.reload();
      const selection = await tiny.dispatch(
        EnumFilterOperations.CHANGE,
        FilterOperation.GT,
        0,
      );
      expect(selection).toEqual([]);
    });

    it('RATE_OF_CHANGE selects points whose relative rate matches', async () => {
      // y = 10, 20, 30, ... → rate at i=1 is (20-10)/|10| = 1.0
      const selection = await rec.dispatch(
        EnumFilterOperations.RATE_OF_CHANGE,
        FilterOperation.GT,
        0.5,
      );
      expect(selection).toContain(1);
    });

    it('FIND_GAPS returns pairs of indexes with large delta', async () => {
      const spacingMs = 15 * 60 * 1000;
      const startMs = Date.UTC(2023, 0, 1);
      const datetimes = [
        startMs,
        startMs + spacingMs,
        startMs + spacingMs + 4 * 60 * 60 * 1000, // gap
        startMs + spacingMs + 4 * 60 * 60 * 1000 + spacingMs,
      ];
      const dataValues = [0, 1, 2, 3];
      const local = new ObservationRecord({ datetimes, dataValues });
      await local.reload();

      const selection = await local.dispatch(
        EnumFilterOperations.FIND_GAPS,
        30,
        TimeUnit.MINUTE,
      );
      expect(selection.sort((a, b) => a - b)).toEqual([1, 2]);
    });

    it('FIND_GAPS returns [] when start >= end', async () => {
      const empty = new ObservationRecord({ datetimes: [], dataValues: [] });
      await empty.reload();
      const selection = await empty.dispatch(
        EnumFilterOperations.FIND_GAPS,
        1,
        TimeUnit.HOUR,
      );
      expect(selection).toEqual([]);
    });

    it('PERSISTENCE selects runs of equal consecutive y of length >= times', async () => {
      const datetimes = Array.from({ length: 10 }, (_, i) => i * 1000);
      const dataValues = [1, 1, 1, 2, 2, 3, 3, 3, 3, 4];
      const local = new ObservationRecord({ datetimes, dataValues });
      await local.reload();

      const selection = await local.dispatch(EnumFilterOperations.PERSISTENCE, 3);
      // Runs of length >= 3: [0,1,2] (value 1) and [5,6,7,8] (value 3)
      expect(selection.sort((a, b) => a - b)).toEqual([0, 1, 2, 5, 6, 7, 8]);
    });

    it('PERSISTENCE returns [] on empty range', async () => {
      const empty = new ObservationRecord({ datetimes: [], dataValues: [] });
      await empty.reload();
      const selection = await empty.dispatch(EnumFilterOperations.PERSISTENCE, 2);
      expect(selection).toEqual([]);
    });

    it('FIND_GAPS respects an optional [from, to] range', async () => {
      const spacingMs = 15 * 60 * 1000;
      const startMs = Date.UTC(2023, 0, 1);
      // Two gaps: one outside the window (between 1 and 2), one inside
      // (between 4 and 5). With the range clipped to [2, 5], the
      // pre-window gap should be invisible to the scan.
      const datetimes = [
        startMs,
        startMs + spacingMs,
        startMs + spacingMs + 4 * 60 * 60 * 1000,                     // pre-window gap
        startMs + spacingMs + 4 * 60 * 60 * 1000 + spacingMs,
        startMs + spacingMs + 4 * 60 * 60 * 1000 + 2 * spacingMs,
        startMs + spacingMs + 4 * 60 * 60 * 1000 + 2 * spacingMs + 4 * 60 * 60 * 1000, // in-window gap
        startMs + spacingMs + 4 * 60 * 60 * 1000 + 2 * spacingMs + 4 * 60 * 60 * 1000 + spacingMs,
      ];
      const dataValues = datetimes.map((_, i) => i);
      const local = new ObservationRecord({ datetimes, dataValues });
      await local.reload();

      const fromTs = datetimes[2];
      const toTs = datetimes[6];
      const selection = await local.dispatch(
        EnumFilterOperations.FIND_GAPS,
        30,
        TimeUnit.MINUTE,
        [fromTs, toTs],
      );
      // The pre-window gap (indices 1-2) is excluded; only the
      // in-window gap (indices 4-5) survives.
      expect(selection.sort((a, b) => a - b)).toEqual([4, 5]);
    });

    it('PERSISTENCE respects an optional [from, to] range', async () => {
      const spacingMs = 15 * 60 * 1000;
      const startMs = Date.UTC(2023, 0, 1);
      const datetimes = Array.from({ length: 10 }, (_, i) => startMs + i * spacingMs);
      // Two plateaus: one in [0..2] (value 1), one in [5..8] (value 3).
      // Range clipped to [3..9] excludes the first plateau entirely.
      const dataValues = [1, 1, 1, 2, 2, 3, 3, 3, 3, 4];
      const local = new ObservationRecord({ datetimes, dataValues });
      await local.reload();

      const fromTs = datetimes[3];
      const toTs = datetimes[9];
      const selection = await local.dispatch(
        EnumFilterOperations.PERSISTENCE,
        3,
        [fromTs, toTs],
      );
      // First plateau falls outside the window; only the second
      // (indices 5..8) qualifies.
      expect(selection.sort((a, b) => a - b)).toEqual([5, 6, 7, 8]);
    });

    it('VALUE_THRESHOLD respects an optional [from, to] range', async () => {
      // Fixture from `buildUniformData(20, 0, 10)`: 20 points,
      // 15-minute spacing starting at `Date.UTC(2023, 0, 1)`.
      // y = 0, 10, ..., 190.
      const startMs = Date.UTC(2023, 0, 1);
      const spacingMs = 15 * 60 * 1000;
      const fromTs = startMs + 5 * spacingMs; // index 5
      const toTs = startMs + 10 * spacingMs; // index 10
      // y >= 80 selects 8..19; intersect with the window → [8, 9, 10].
      const selection = await rec.dispatch(
        EnumFilterOperations.VALUE_THRESHOLD,
        { filters: [{ operator: FilterOperation.GTE, value: 80 }], match: 'any' },
        [fromTs, toTs],
      );
      expect(selection.sort((a, b) => a - b)).toEqual([8, 9, 10]);
    });

    it('CHANGE respects an optional [from, to] range', async () => {
      const startMs = Date.UTC(2023, 0, 1);
      const spacingMs = 15 * 60 * 1000;
      const fromTs = startMs + 5 * spacingMs;
      const toTs = startMs + 10 * spacingMs;
      // Δ between every adjacent pair is 10 (uniform step). The
      // kernel reads `Y[i-1]`, so the scan starts at the first
      // index >= start within the window — indices 5..10. Every
      // sample matches `>= 10`.
      const selection = await rec.dispatch(
        EnumFilterOperations.CHANGE,
        FilterOperation.GTE,
        10,
        [fromTs, toTs],
      );
      expect(selection.sort((a, b) => a - b)).toEqual([5, 6, 7, 8, 9, 10]);
    });

    it('RATE_OF_CHANGE respects an optional [from, to] range', async () => {
      const startMs = Date.UTC(2023, 0, 1);
      const spacingMs = 15 * 60 * 1000;
      const fromTs = startMs + 5 * spacingMs;
      const toTs = startMs + 10 * spacingMs;
      // Same fixture (y = i*10) → relative rate at each i is
      // (10) / |Y[i-1]|. All > 0; bounding the scan to indices
      // 5..10 returns those indices.
      const selection = await rec.dispatch(
        EnumFilterOperations.RATE_OF_CHANGE,
        FilterOperation.GT,
        0,
        [fromTs, toTs],
      );
      expect(selection.sort((a, b) => a - b)).toEqual([5, 6, 7, 8, 9, 10]);
    });

    it('range argument with bounds beyond data extent yields []', async () => {
      const farFuture = Date.UTC(2099, 0, 1);
      const selection = await rec.dispatch(
        EnumFilterOperations.VALUE_THRESHOLD,
        { filters: [{ operator: FilterOperation.GTE, value: 0 }], match: 'any' },
        [farFuture, farFuture + 1000],
      );
      expect(selection).toEqual([]);
    });

    it('SELECTION echoes input and pops history when cleared', async () => {
      const selection = await rec.dispatch(
        EnumFilterOperations.SELECTION,
        [1, 2, 3],
      );
      expect(selection).toEqual([1, 2, 3]);
      const historyLenWithSelection = rec.history.length;

      // Clearing selection removes the history entry
      await rec.dispatch(EnumFilterOperations.SELECTION, []);
      expect(rec.history.length).toBe(historyLenWithSelection - 1);
    });

    it('dispatchFilter replaces the trailing filter entry rather than stacking', async () => {
      await rec.dispatch(EnumFilterOperations.VALUE_THRESHOLD, { filters: [{ operator: FilterOperation.GTE, value: 100 }], match: 'any' });
      const lenAfterFirst = rec.history.length;
      await rec.dispatch(EnumFilterOperations.VALUE_THRESHOLD, { filters: [{ operator: FilterOperation.GTE, value: 150 }], match: 'any' });
      expect(rec.history.length).toBe(lenAfterFirst);
      expect(rec.history[rec.history.length - 1].method).toBe(
        EnumFilterOperations.VALUE_THRESHOLD,
      );
    });
  });

  describe('history management', () => {
    let rec: ObservationRecord;
    beforeEach(async () => {
      rec = new ObservationRecord(mockRawData);
      await rec.reload();
    });

    it('reload() restores the raw dataset and clears history', async () => {
      const indexes = distinctSortedInts(10, 0, rec.dataX.length - 1);
      const originalLen = rec.dataX.length;
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, indexes],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      expect(rec.dataX.length).toBe(originalLen - 10);

      await rec.reload();
      expect(rec.dataX.length).toBe(originalLen);
      expect(rec.history).toEqual([]);
    });

    describe('previewHistory', () => {
      const twoDeletes = () =>
        rec.dispatch([
          [EnumFilterOperations.SELECTION, [0, 1]],
          [EnumEditOperations.DELETE_POINTS],
          [EnumFilterOperations.SELECTION, [0]],
          [EnumEditOperations.DELETE_POINTS],
        ]);

      it('shows an earlier step and keeps the later ones listed', async () => {
        await twoDeletes();
        const later = rec.history.slice(2);

        // Only the first SELECTION + DELETE pair (entries 0 + 1) applies.
        await rec.previewHistory(1);

        expect(rec.dataX.length).toBe(mockRawData.datetimes.length - 2);
        expect(rec.history).toHaveLength(4);
        expect(rec.history.slice(2)).toEqual(later);
        expect(rec.previewIndex).toBe(1);
      });

      it('previews the untouched data at -1', async () => {
        await twoDeletes();
        await rec.previewHistory(-1);
        expect(rec.dataX.length).toBe(mockRawData.datetimes.length);
        expect(rec.history).toHaveLength(4);
        expect(rec.previewIndex).toBe(-1);
      });

      it('returns to the whole history', async () => {
        await twoDeletes();
        const len = rec.dataX.length;
        await rec.previewHistory(1);

        await rec.exitPreview();

        expect(rec.dataX.length).toBe(len);
        expect(rec.history).toHaveLength(4);
        expect(rec.previewIndex).toBeNull();
      });

      it('treats previewing the last step as returning', async () => {
        await twoDeletes();
        await rec.previewHistory(1);
        await rec.previewHistory(3);
        expect(rec.previewIndex).toBeNull();
        expect(rec.dataX.length).toBe(mockRawData.datetimes.length - 3);
      });

      it('refuses edits while previewing', async () => {
        await twoDeletes();
        await rec.previewHistory(1);
        await expect(
          rec.dispatch(EnumFilterOperations.SELECTION, [0])
        ).rejects.toBeInstanceOf(HistoryPreviewError);
        await expect(
          rec.dispatch(EnumEditOperations.ADD_POINTS, [[1, 1]])
        ).rejects.toBeInstanceOf(HistoryPreviewError);
        expect(rec.history).toHaveLength(4);
      });

      it('undoes the last step of the whole history, ending the preview', async () => {
        await twoDeletes();
        await rec.previewHistory(0);

        await rec.undo();

        expect(rec.previewIndex).toBeNull();
        expect(rec.history).toHaveLength(3);
        expect(rec.redoStack).toHaveLength(1);
      });

      it('redoes on top of the whole history, ending the preview', async () => {
        await twoDeletes();
        await rec.undo();
        await rec.previewHistory(-1);

        await rec.redo();

        expect(rec.previewIndex).toBeNull();
        expect(rec.history).toHaveLength(4);
        expect(rec.dataX.length).toBe(mockRawData.datetimes.length - 3);
      });

      it('keeps the redo stack while previewing', async () => {
        await twoDeletes();
        await rec.undo();
        await rec.previewHistory(0);
        expect(rec.redoStack).toHaveLength(1);
        await rec.exitPreview();
        expect(rec.redoStack).toHaveLength(1);
      });

      it('ends on a reload', async () => {
        await twoDeletes();
        await rec.previewHistory(1);
        await rec.reload();
        expect(rec.previewIndex).toBeNull();
      });
    });

    it('keeps comment and attribution across a step preview', async () => {
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0, 1]],
        [EnumEditOperations.DELETE_POINTS],
        [EnumFilterOperations.SELECTION, [0]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      rec.history[0]!.performedBy = 'Ada Lovelace';
      rec.history[0]!.comment = 'Dropped the spike';
      rec.history[1]!.performedBy = 'Grace Hopper';

      await rec.previewHistory(1);

      expect(rec.history[0]!.performedBy).toBe('Ada Lovelace');
      expect(rec.history[0]!.comment).toBe('Dropped the spike');
      expect(rec.history[1]!.performedBy).toBe('Grace Hopper');
    });

    it('re-measures execution timing rather than carrying it over', async () => {
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0, 1]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      rec.history[0]!.performedBy = 'Ada Lovelace';
      rec.history[0]!.execution!.durationMs = 9999;

      // Step 0 is replayed; previewing the last step would replay nothing.
      await rec.previewHistory(0);

      expect(rec.history[0]!.performedBy).toBe('Ada Lovelace');
      // The timing describes the run that just happened, not the old one.
      expect(rec.history[0]!.execution!.durationMs).not.toBe(9999);
    });

    it('keeps comment and attribution across undo', async () => {
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0, 1]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      rec.history[0]!.performedBy = 'Ada Lovelace';
      rec.history[0]!.comment = 'Why this selection';

      await rec.undo();

      expect(rec.history).toHaveLength(1);
      expect(rec.history[0]!.performedBy).toBe('Ada Lovelace');
      expect(rec.history[0]!.comment).toBe('Why this selection');
    });

    it('keeps comment and attribution across redo', async () => {
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0, 1]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      rec.history[1]!.performedBy = 'Grace Hopper';
      rec.history[1]!.comment = 'Removed the pair';

      await rec.undo();
      await rec.redo();

      const last = rec.history[rec.history.length - 1]!;
      expect(last.method).toBe(EnumEditOperations.DELETE_POINTS);
      expect(last.performedBy).toBe('Grace Hopper');
      expect(last.comment).toBe('Removed the pair');
    });

    it('removeHistoryItem replays history without the removed entry', async () => {
      const originalLen = rec.dataX.length;
      // Two SELECTION + DELETE pairs (entries 0..3).
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0, 1, 2]],
        [EnumEditOperations.DELETE_POINTS],
        [EnumFilterOperations.SELECTION, [0]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      expect(rec.dataX.length).toBe(originalLen - 4);

      // Remove the first SELECTION entry (index 0). Replay drops
      // the now-orphaned first DELETE_POINTS (no preceding SELECTION
      // → wrapper bails) and runs the second SELECTION + DELETE
      // pair, which removes one point.
      await rec.removeHistoryItem(0);
      expect(rec.dataX.length).toBe(originalLen - 1);
    });

    // Removing the ADD_POINTS leaves the two thresholds side by side, so the
    // replay merges them into one entry and every later entry moves up.
    it('keeps each comment on its own operation when replay merges entries', async () => {
      await rec.dispatch([
        [EnumFilterOperations.VALUE_THRESHOLD, { filters: [{ operator: 'Greater than', value: 1 }], match: 'any' }],
        [EnumEditOperations.ADD_POINTS, [[rec.dataX[1]! + 1, 5]]],
        [EnumFilterOperations.VALUE_THRESHOLD, { filters: [{ operator: 'Greater than', value: 2 }], match: 'any' }],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      rec.history.forEach((item, i) => {
        item.comment = `step ${i}`;
        item.performedBy = `user ${i}`;
      });

      await rec.removeHistoryItem(1);

      expect(rec.history.map((h) => h.method)).toEqual([
        EnumFilterOperations.VALUE_THRESHOLD,
        EnumEditOperations.DELETE_POINTS,
      ]);
      expect(rec.history.map((h) => h.comment)).toEqual(['step 2', 'step 3']);
      expect(rec.history.map((h) => h.performedBy)).toEqual(['user 2', 'user 3']);
    });

    describe('restoreHistory', () => {
      it('puts back steps that were undone and replaced', async () => {
        const originalLen = rec.dataX.length;
        await rec.dispatch([
          [EnumFilterOperations.SELECTION, [0, 1]],
          [EnumEditOperations.DELETE_POINTS],
        ]);
        const saved = [...rec.history];
        await rec.undo();
        await rec.dispatch(EnumEditOperations.CHANGE_VALUES, Operator.ADD, 1);

        await rec.restoreHistory(saved);

        expect(rec.history.map((h) => h.method)).toEqual([
          EnumFilterOperations.SELECTION,
          EnumEditOperations.DELETE_POINTS,
        ]);
        expect(rec.dataX.length).toBe(originalLen - 2);
        expect(rec.redoStack).toHaveLength(0);
      });

      it('keeps comment and attribution', async () => {
        await rec.dispatch([
          [EnumFilterOperations.SELECTION, [0, 1]],
          [EnumEditOperations.DELETE_POINTS],
        ]);
        rec.history[1]!.comment = 'Removed the pair';
        rec.history[1]!.performedBy = 'Grace Hopper';
        const saved = [...rec.history];

        await rec.restoreHistory(saved);

        expect(rec.history[1]!.comment).toBe('Removed the pair');
        expect(rec.history[1]!.performedBy).toBe('Grace Hopper');
      });
    });
  });

  describe('dispatchFilterWithin', () => {
    const { datetimes, dataValues } = buildUniformData(20);
    let rec: ObservationRecord;

    beforeEach(async () => {
      rec = new ObservationRecord({ datetimes, dataValues });
      await rec.reload();
    });

    it('keeps only the matches that were already selected', async () => {
      await rec.dispatchFilter(EnumFilterOperations.SELECTION, [2, 10, 17, 18]);
      const result = await rec.dispatchFilterWithin(
        [2, 10, 17, 18],
        EnumFilterOperations.VALUE_THRESHOLD,
        { [FilterOperation.GT]: 15 }
      );
      expect(result).toEqual([17, 18]);
    });

    it('records the narrowed selection, so replay gives the same points', async () => {
      await rec.dispatchFilter(EnumFilterOperations.SELECTION, [2, 10, 17, 18]);
      await rec.dispatchFilterWithin(
        [2, 10, 17, 18],
        EnumFilterOperations.VALUE_THRESHOLD,
        { [FilterOperation.GT]: 15 }
      );
      expect(rec.history.map((h) => [h.method, h.selected])).toEqual([
        [EnumFilterOperations.SELECTION, [17, 18]],
      ]);

      await rec.dispatchAction(EnumEditOperations.DELETE_POINTS);
      await rec.undo();
      await rec.redo();
      expect(rec.dataX.length).toBe(18);
      expect(rec.history[0]!.selected).toEqual([17, 18]);
    });

    it('re-runs against the same base, not the last result', async () => {
      const base = [2, 10, 17, 18];
      await rec.dispatchFilter(EnumFilterOperations.SELECTION, base);
      await rec.dispatchFilterWithin(base, EnumFilterOperations.VALUE_THRESHOLD, {
        [FilterOperation.GT]: 17,
      });
      const widened = await rec.dispatchFilterWithin(
        base,
        EnumFilterOperations.VALUE_THRESHOLD,
        { [FilterOperation.GT]: 5 }
      );
      expect(widened).toEqual([10, 17, 18]);
      expect(rec.history).toHaveLength(1);
    });

    it('clears the selection when nothing selected matches', async () => {
      await rec.dispatchFilter(EnumFilterOperations.SELECTION, [2, 3]);
      const result = await rec.dispatchFilterWithin(
        [2, 3],
        EnumFilterOperations.VALUE_THRESHOLD,
        { [FilterOperation.GT]: 15 }
      );
      expect(result).toEqual([]);
      expect(rec.history).toHaveLength(0);
    });

    it('refuses a selection as the filter', async () => {
      await expect(
        rec.dispatchFilterWithin([1], EnumFilterOperations.SELECTION, [1])
      ).rejects.toThrow();
    });
  });

  describe('execution extent', () => {
    const { datetimes, dataValues, startMs, spacingMs } = buildUniformData(20);
    const at = (i: number) => startMs + i * spacingMs;
    let rec: ObservationRecord;

    beforeEach(async () => {
      rec = new ObservationRecord({ datetimes, dataValues });
      await rec.reload();
    });

    it('spans the points a selection picked', async () => {
      await rec.dispatchFilter(EnumFilterOperations.SELECTION, [7, 3, 5]);
      expect(rec.history[0]!.execution.extent).toEqual({
        begin: at(3),
        end: at(7),
      });
    });

    it('spans a filter result', async () => {
      await rec.dispatchFilter(EnumFilterOperations.VALUE_THRESHOLD, { filters: [{ operator: FilterOperation.GT, value: 15 }], match: 'any' });
      expect(rec.history[0]!.execution.extent).toEqual({
        begin: at(16),
        end: at(19),
      });
    });

    it('keeps the datetimes a delete removed, not the indices left behind', async () => {
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [0, 1]],
        [EnumEditOperations.DELETE_POINTS],
        [EnumFilterOperations.SELECTION, [0, 1]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      expect(rec.history[1]!.execution.extent).toEqual({
        begin: at(0),
        end: at(1),
      });
      // Same indices, but by then they held the next two points.
      expect(rec.history[3]!.execution.extent).toEqual({
        begin: at(2),
        end: at(3),
      });
    });

    it('spans the selection an edit took from a filter', async () => {
      await rec.dispatchFilter(EnumFilterOperations.VALUE_THRESHOLD, { filters: [{ operator: FilterOperation.GT, value: 17 }], match: 'any' });
      await rec.dispatchAction(EnumEditOperations.DELETE_POINTS);
      expect(rec.history[1]!.execution.selectionSize).toBe(2);
      expect(rec.history[1]!.execution.extent).toEqual({
        begin: at(18),
        end: at(19),
      });
    });

    it('spans the points an insert added', async () => {
      await rec.dispatchAction(EnumEditOperations.ADD_POINTS, [
        [at(30), 1],
        [at(25), 1],
      ]);
      expect(rec.history[0]!.execution.extent).toEqual({
        begin: at(25),
        end: at(30),
      });
    });

    it('is recomputed on replay', async () => {
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [2, 4]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      rec.history[1]!.execution.extent = undefined;
      await rec.undo();
      await rec.redo();
      expect(rec.history[1]!.execution.extent).toEqual({
        begin: at(2),
        end: at(4),
      });
    });
  });

  describe('execution times', () => {
    const { datetimes, dataValues, startMs, spacingMs } = buildUniformData(20);
    const at = (i: number) => startMs + i * spacingMs;
    let rec: ObservationRecord;

    beforeEach(async () => {
      rec = new ObservationRecord({ datetimes, dataValues });
      await rec.reload();
    });

    const times = (i: number) => Array.from(rec.history[i]!.execution.times ?? []);

    it('lists every point a scattered selection picked, in time order', async () => {
      await rec.dispatchFilter(EnumFilterOperations.SELECTION, [7, 3, 5]);
      expect(times(0)).toEqual([at(3), at(5), at(7)]);
    });

    it('lists the points an edit took from the selection, before it moved them', async () => {
      await rec.dispatch([
        [EnumFilterOperations.SELECTION, [2, 9]],
        [EnumEditOperations.DELETE_POINTS],
        [EnumFilterOperations.SELECTION, [2]],
        [EnumEditOperations.DELETE_POINTS],
      ]);
      expect(times(1)).toEqual([at(2), at(9)]);
      // Index 2 held the next point by then.
      expect(times(3)).toEqual([at(3)]);
    });

    it('lists the points an insert added', async () => {
      await rec.dispatchAction(EnumEditOperations.ADD_POINTS, [
        [at(30), 1],
        [at(25), 1],
      ]);
      expect(times(0)).toEqual([at(25), at(30)]);
    });

    it('is left out when the history is saved', async () => {
      await rec.dispatchFilter(EnumFilterOperations.SELECTION, [1, 4]);
      const saved = serializeHistory(rec, {
        startDate: new Date(at(0)).toISOString(),
        endDate: new Date(at(19)).toISOString(),
      });
      expect(JSON.stringify(saved)).not.toContain('times');
    });
  });

  describe('dispatch', () => {
    it('runs a batched sequence and returns the last response', async () => {
      const rec = new ObservationRecord(mockRawData);
      await rec.reload();
      const result = await rec.dispatch([
        [EnumFilterOperations.SELECTION, [1, 2, 3]],
        [EnumEditOperations.CHANGE_VALUES, Operator.ADD, 1],
      ]);
      // CHANGE_VALUES returns [] by design; the test exercises the batched path.
      expect(Array.isArray(result)).toBe(true);
    });

    it('swallows errors thrown inside an action without aborting', async () => {
      const rec = new ObservationRecord(mockRawData);
      await rec.reload();
      // Unknown action strings fall through; dispatch should not throw.
      await expect(
        rec.dispatch('NOT_A_REAL_OP' as any, []),
      ).resolves.toBeDefined();
    });
  });
});
