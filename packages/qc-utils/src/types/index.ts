import { DataSource } from "../models";
import { ObservationRecord } from "../utils/plotting/observation-record";

export type EnumDictionary<T extends string | symbol | number, U> = {
  [K in T]: U;
};

export enum TimeUnit {
  SECOND = "s",
  MINUTE = "m",
  HOUR = "h",
  DAY = "D",
  WEEK = "W",
  MONTH = "M",
  YEAR = "Y",
}

export enum EnumEditOperations {
  ADD_POINTS = "ADD_POINTS",
  CHANGE_VALUES = "CHANGE_VALUES",
  /**
   * Single-operation assignment of distinct values at distinct indices.
   * Args: `(indices: number[], values: number[])` — parallel arrays where
   * `values[i]` is written to `dataY[indices[i]]`. No workers, no per-row
   * ceremony. Intended for table-driven edits.
   */
  ASSIGN_VALUES_BULK = "ASSIGN_VALUES_BULK",
  DELETE_POINTS = "DELETE_POINTS",
  DRIFT_CORRECTION = "DRIFT_CORRECTION",
  INTERPOLATE = "INTERPOLATE",
  SHIFT_DATETIMES = "SHIFT_DATETIMES",
  /**
   * Single-operation assignment of distinct datetimes at distinct indices.
   * Args: `(indices: number[], datetimes: number[])` — parallel arrays of
   * epoch-milliseconds. Runs one combined delete + add under the hood.
   */
  ASSIGN_DATETIMES_BULK = "ASSIGN_DATETIMES_BULK",
  FILL_GAPS = "FILL_GAPS",
}

export enum EnumFilterOperations {
  FIND_GAPS = "FIND_GAPS",
  PERSISTENCE = "PERSISTENCE",
  CHANGE = "CHANGE",
  RATE_OF_CHANGE = "RATE_OF_CHANGE",
  VALUE_THRESHOLD = "VALUE_THRESHOLD",
  DATETIME_RANGE = "DATETIME_RANGE",
  SELECTION = "SELECTION",
}

export enum FilterOperation {
  LT = "Less than",
  LTE = "Less than or equal to",
  GT = "Greater than",
  GTE = "Greater than or equal to",
  E = "Equal",
  NE = "Not equal to",
}

export interface ValueFilter {
  operator: FilterOperation;
  value: number;
}

/** `any` selects points matching at least one filter; `all` requires every filter. */
export type FilterMatch = "any" | "all";

export interface ValueThresholdArgs {
  filters: ValueFilter[];
  match: FilterMatch;
}

export enum Operator {
  ADD = "ADD",
  SUB = "SUB",
  MULT = "MULT",
  DIV = "DIV",
  ASSIGN = "ASSIGN",
}

export enum LogicalOperation {
  LT = "Less than",
  LTE = "Less than or equal to",
  GT = "Greater than",
  GTE = "Greater than or equal to",
  E = "Equal",
}

/**
 * Per-dispatch runtime information attached to every `HistoryItem`.
 *
 * Populated in two phases by `ObservationRecord.dispatchAction` /
 * `dispatchFilter`:
 *
 *   - **Push time**: `startedAt`, `inFlight: true`, `datasetSize`,
 *     and (for selection-consuming edits) `selectionSize` are set
 *     before the handler runs.
 *   - **Resolve time**: `status`, `durationMs`, `mode`, and (for
 *     filters) `selectionSize` are set when the handler returns or
 *     throws.
 *
 * The qc-app reads this object to drive the EditHistory UI
 * (per-row spinner via `inFlight`, failure badge via `status`,
 * duration text via `durationMs`, dev-only worker/inline chip via
 * `mode`). Replays from `undo()` / `redo()` / `applyHistory` build
 * a fresh execution record for the new run rather than re-stamping
 * the saved one.
 */
export interface HistoryExecution {
  /**
   * Wall-clock epoch-milliseconds (UTC) when the dispatch site pushed
   * this entry. Re-stamped on every replay so the in-memory value
   * always reflects the current session's execution. `serializeHistory`
   * persists it for audit; the script loader does not restore it.
   */
  startedAt: number;
  /**
   * True from the moment the dispatch pushed the entry until the
   * handler resolves (success or failure). Drives per-row spinners
   * in the qc-app.
   */
  inFlight: boolean;
  /** Final outcome — `undefined` while `inFlight` is `true`. */
  status?: "success" | "failed";
  /**
   * Wall-clock duration in milliseconds. Set after the handler
   * resolves. `undefined` while `inFlight`.
   */
  durationMs?: number;
  /**
   * Whether the op actually ran on a web worker or inline on the
   * main thread. Populated based on the calibration decision and
   * any always-inline / always-worker handler behaviour. Mainly
   * useful in dev for verifying that the calibration layer is
   * routing as expected.
   */
  mode?: "worker" | "inline";
  /**
   * Number of observations in the record at the time the op ran,
   * captured at push time. Reflects the pre-edit shape — i.e.
   * exactly what the handler saw on entry. Useful for retrospective
   * perf inspection: "this op took 300ms because the record had
   * 500k points."
   */
  datasetSize?: number;
  /**
   * Number of indices the op acted on. For filters this is the
   * size of the resulting selection (populated at resolve time);
   * for selection-consuming edits it's the size of the preceding
   * entry's selection, a SELECTION or a filter result (populated at
   * push time). `undefined` when not
   * applicable (e.g. ADD_POINTS, which is datetime-addressed).
   */
  selectionSize?: number;
  /**
   * Epoch-ms datetimes of the first and last points the op acted on, read
   * from the data as it stood when the op ran. Indices shift with later
   * edits; these don't, so a consumer can say which period a step touched.
   * Filters: their resulting selection. Selection-consuming edits: the
   * preceding entry's selection, before the edit, so SHIFT_DATETIMES reports
   * where the points were, not where they moved. ADD_POINTS and FILL_GAPS: the
   * points they inserted. `undefined` when the op touched no points.
   * Runtime-only like `selected`: recomputed on replay, never serialized.
   */
  extent?: { begin: number; end: number };
  /**
   * Epoch-ms datetimes of every point the op acted on, ascending, under the
   * same rules as `extent`, so a consumer can list exactly which points a
   * scattered selection touched. Runtime-only: recomputed on replay, never
   * serialized.
   */
  times?: Float64Array;
}

export type HistoryItem = {
  method: EnumEditOperations | EnumFilterOperations;
  args?: any[];
  selected?: number[];
  /**
   * Free-text note explaining why this operation was applied. Authored
   * by the operator, round-tripped through save/load, and never read by
   * the engine.
   */
  comment?: string;
  /**
   * Who applied this operation, for display. Server-assigned provenance
   * rather than authored input: `applyHistory` and every replay carry it
   * from the stored operation, and it is never sent back as part of one.
   */
  performedBy?: string;
  /**
   * Per-dispatch runtime information. Always present; some fields
   * populate at push time, others fill in after the handler resolves.
   * See `HistoryExecution` for the two-phase population rules.
   */
  execution: HistoryExecution;
};

// --- QC History (save / load format) -----------------------------
// See `docs/QC_HISTORY.md` for the full design rationale.

/** The wall-clock window the QC history was authored against. The
 *  loader is responsible for fetching this exact range of
 *  observations into the target `ObservationRecord` before
 *  replaying. ISO-8601 strings (not `Date`) so the type round-trips
 *  cleanly through `JSON.stringify`/`JSON.parse`. */
export type QcHistoryWindow = {
  startDate: string;
  endDate: string;
};

/**
 * The execution record persisted alongside a saved history operation.
 * Mirrors `HistoryExecution` minus the runtime-only `inFlight` flag,
 * since a serialized op is always "resolved" by definition. Every
 * field is optional so pre-v1.1 QC histories (and any consumer that
 * hand-writes the JSON) still load.
 *
 * Replays do **not** restore these values onto the new
 * `HistoryItem.execution`; the dispatch site stamps fresh runtime
 * data for the current session. Persistence is for audit only:
 * "this op originally ran inline on a 50k record in 240ms."
 */
export type QcHistoryExecution = {
  startedAt?: number;
  status?: "success" | "failed";
  durationMs?: number;
  mode?: "worker" | "inline";
  datasetSize?: number;
  selectionSize?: number;
};

/** A single replayable operation entry. Mirrors the
 *  `[method, ...args]` tuple shape that
 *  `ObservationRecord.dispatch` accepts. `execution` carries
 *  per-dispatch audit data (timing, mode, dataset shape) round-
 *  tripped verbatim so the saved QC history preserves the authoring
 *  context for review. */
export type QcHistoryOperation = {
  method: EnumEditOperations | EnumFilterOperations;
  args: any[];
  /** Operator's note for this operation; absent when none was written. */
  comment?: string;
  /** Display name of whoever applied it. Audit only, like `execution`. */
  performedBy?: string;
  execution?: QcHistoryExecution;
};

/** A serialized QC history. Schema `version: "1"`. */
export type QcHistory = {
  version: "1";
  createdAt: string;
  window: QcHistoryWindow;
  operations: QcHistoryOperation[];
};

/** Returned by `applyHistory` — per-op success/failure tally. */
export type ApplyHistoryReport = {
  applied: number;
  failed: Array<{ index: number; method: string; error: string }>;
};

export type DataPoint = {
  date: Date;
  value: number;
};

export type DataArray = [string, number][];

export interface GraphSeries {
  id: string;
  name: string;
  data: ObservationRecord;
  yAxisLabel: string;
  seriesOption: any;
}

export type TimeSpacingUnit = "seconds" | "minutes" | "hours" | "days";

export type DatastreamType = "timeSeriesCoverage" | "profileCoverage";

export interface Tag {
  key: string;
  value: string;
}

export type Frequency = "daily" | "weekly" | "monthly" | null;

export class HydroShareArchive {
  id: string;
  monitoringSiteId: string;
  link: string;
  frequency: Frequency;
  path: string;
  datastreamIds: string[];
  publicResource: boolean;

  constructor() {
    this.id = "";
    this.monitoringSiteId = "";
    this.link = "";
    this.frequency = null;
    this.path = "HydroShare";
    this.datastreamIds = [];
    this.publicResource = false;
  }
}

export class PostHydroShareArchive extends HydroShareArchive {
  resourceTitle?: string;
  resourceAbstract?: string;
  resourceKeywords?: string[];

  constructor() {
    super();
    this.resourceTitle = undefined;
    this.resourceAbstract = undefined;
    this.resourceKeywords = undefined;
  }
}

export class MonitoringSite {
  id: string;
  workspaceId: string;
  name: string;
  latitude?: number | "";
  longitude?: number | "";
  elevationM?: number | "";
  elevationDatum: string;
  state: string;
  county: string;
  country: string;
  tags: Tag[];
  hydroShareArchive?: HydroShareArchive | null;
  type: string;
  code: string;
  isPrivate: boolean;
  description: string;
  dataDisclaimer: string;

  constructor() {
    this.id = "";
    this.workspaceId = "";
    this.name = "";
    this.tags = [];
    this.type = "";
    this.code = "";
    this.elevationDatum = "WGS84";
    this.state = "";
    this.county = "";
    this.country = "";
    this.isPrivate = false;
    this.description = "";
    this.dataDisclaimer = "";
  }
}

export interface MonitoringSiteWithColor extends MonitoringSite {
  color?: {
    borderColor: string;
    background: string;
    glyphColor: string;
  };
  tagValue?: string;
}

export class Datastream {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  monitoringSiteId: string;
  type: DatastreamType;
  zReference: string | null;
  zUnitId: string | null;
  zMin: number | null;
  zMax: number | null;
  status?: string;
  sampledMedium: string;
  noDataValue: number;
  aggregationStatistic: string;
  unitId: string;
  observedPropertyId: string;
  methodId: string;
  processingLevelId: string;
  isPrivate: boolean;
  isRestricted: boolean;
  phenomenonBeginTime?: string | null;
  phenomenonEndTime?: string | null;
  intendedTimeSpacing?: number;
  intendedTimeSpacingUnit?: TimeSpacingUnit | null;
  timeAggregationInterval: number | null;
  timeAggregationIntervalUnit: TimeSpacingUnit;
  dataSourceId?: string | null;
  valueCount: number;

  constructor(monitoringSiteId?: string) {
    this.id = "";
    this.workspaceId = "";
    this.name = "";
    this.description = "";
    this.monitoringSiteId = monitoringSiteId || "";
    this.type = "timeSeriesCoverage";
    this.zReference = null;
    this.zUnitId = null;
    this.zMin = null;
    this.zMax = null;
    this.sampledMedium = "";
    this.noDataValue = -9999;
    this.aggregationStatistic = "";
    this.unitId = "";
    this.observedPropertyId = "";
    this.methodId = "";
    this.processingLevelId = "";
    this.timeAggregationInterval = null;
    this.timeAggregationIntervalUnit = "seconds";
    this.isPrivate = true;
    this.isRestricted = false;
    this.valueCount = 0;
  }
}

export interface DatastreamExtended {
  id: string;
  name: string;
  description: string;
  type: DatastreamType;
  zReference?: string | null;
  zUnitId?: string | null;
  zMin?: number | null;
  zMax?: number | null;
  status?: string;
  sampledMedium: string;
  noDataValue: number;
  aggregationStatistic: string;
  isPrivate: boolean;
  isRestricted: boolean;
  phenomenonBeginTime?: string | null;
  phenomenonEndTime?: string | null;
  intendedTimeSpacing?: number;
  intendedTimeSpacingUnit?: TimeSpacingUnit | null;
  timeAggregationInterval: number | null;
  timeAggregationIntervalUnit: TimeSpacingUnit;
  dataSourceId?: string | null;
  valueCount: number;

  monitoringSite: MonitoringSite;
  workspace: Workspace;
  unit: Unit;
  observedProperty: ObservedProperty;
  method: Method;
  processingLevel: ProcessingLevel;
  dataSource: DataSource;
}

export class Unit {
  id: string;
  workspaceId: string;
  name: string;
  symbol: string;
  definition: string;
  type: string;

  constructor() {
    this.id = "";
    this.workspaceId = "";
    this.name = "";
    this.symbol = "";
    this.definition = "";
    this.type = "";
  }
}

export class Method {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  code: string;
  type: string;
  definition: string;
  sensorModel: string;
  sensorModelManufacturer: string;
  sensorModelDefinition: string;

  constructor() {
    this.id = "";
    this.workspaceId = "";
    this.name = "";
    this.description = "";
    this.code = "";
    this.type = "Instrument Deployment";
    this.definition = "";
    this.sensorModel = "";
    this.sensorModelManufacturer = "";
    this.sensorModelDefinition = "";
  }
}

export class ObservedProperty {
  id: string;
  workspaceId: string;
  name: string;
  definition: string;
  description: string;
  type: string;
  code: string;

  constructor() {
    this.id = "";
    this.workspaceId = "";
    this.name = "";
    this.definition = "";
    this.description = "";
    this.type = "Hydrology";
    this.code = "";
  }
}

export class ProcessingLevel {
  id: string;
  workspaceId: string;
  code: string;
  name: string;
  description: string;
  definition: string;

  constructor() {
    this.id = "";
    this.workspaceId = "";
    this.code = "";
    this.name = "";
    this.description = "";
    this.definition = "";
  }
}

export class ResultQualifier {
  id: string;
  workspaceId: string;
  code: string;
  description: string;

  constructor() {
    this.id = "";
    this.workspaceId = "";
    this.code = "";
    this.description = "";
  }
}

export class Organization {
  name?: string;
  code?: string;
  type?: string;
  description?: string;
  link?: string;

  constructor() { }
}

export class User {
  id: string;
  email: string;
  password: string;
  firstName: string;
  middleName: string;
  lastName: string;
  phone: string;
  address: string;
  organization?: Organization | null;
  type: string;
  link: string;
  isStaff: boolean;
  isSuperuser: boolean;
  /** `null` means unlimited; `0` means the user can't own workspaces. */
  ownedWorkspaceLimit: number | null;
  hydroShareConnected: boolean;

  constructor() {
    this.id = "";
    this.email = "";
    this.password = "";
    this.firstName = "";
    this.middleName = "";
    this.lastName = "";
    this.phone = "";
    this.address = "";
    this.type = "";
    this.link = "";
    this.isStaff = false;
    this.isSuperuser = false;
    this.ownedWorkspaceLimit = 1;
    this.hydroShareConnected = false;
  }
}

export interface Photo {
  name: string;
  link: string;
}

export class OAuthProvider {
  id: string;
  name: string;
  iconLink: string | null;
  signupEnabled: boolean;
  connectEnabled: boolean;

  constructor() {
    this.id = "";
    this.name = "";
    this.iconLink = null;
    this.signupEnabled = true;
    this.connectEnabled = true;
  }
}

export enum PermissionAction {
  Global = "*",
  View = "view",
  Create = "create",
  Edit = "edit",
  Delete = "delete",
}

export enum PermissionResource {
  Global = "*",
  Workspace = "Workspace",
  Collaborator = "Collaborator",
  MonitoringSite = "MonitoringSite",
  Datastream = "Datastream",
  Method = "Method",
  Unit = "Unit",
  ObservedProperty = "ObservedProperty",
  ProcessingLevel = "ProcessingLevel",
  Observation = "Observation",
}

export interface Permission {
  action: PermissionAction;
  resource: PermissionResource;
}

export interface CollaboratorRole {
  name: string;
  description: string;
  id: string;
  workspaceId: string;
  isApikeyRole: boolean;
  isUserRole: boolean;
  permissions: Permission[];
}

export class ApiKey {
  id = "";
  key = "";
  name = "";
  description = "";
  isActive = true;
  expiresAt = "";
  createdAt = "";
  lastUsed = "";
  workspaceId = "";
  role: CollaboratorRole | null = null;

  constructor(init?: Partial<ApiKey>) {
    Object.assign(this, init);
  }
}

export interface WorkspaceData {
  id: string;
  name: string;
  isPrivate: boolean;
  owner: User;
  collaboratorRole: CollaboratorRole;
  pendingTransferTo?: User | null;
}

export class Workspace {
  id: string;
  name: string;
  isPrivate: boolean;
  owner: UserInfo | null;
  collaboratorRole: CollaboratorRole | null;
  pendingTransferTo?: UserInfo | null;

  constructor() {
    this.id = "";
    this.name = "";
    this.isPrivate = false;
    this.owner = null;
    this.collaboratorRole = null;
    this.pendingTransferTo = null;
  }
}

export interface UserInfo {
  name: string;
  email: string;
  phone: string;
  address: string;
  link: string;
  type: string;
  organizationName: string;
}

export class Collaborator {
  user: UserInfo;
  role: CollaboratorRole;

  constructor() {
    this.user = {
      phone: "",
      address: "",
      link: "",
      type: "",
      name: "",
      email: "",
      organizationName: "",
    };
    this.role = {
      name: "",
      description: "",
      id: "",
      isApikeyRole: false,
      isUserRole: false,
      workspaceId: "",
      permissions: [],
    };
  }
}

export interface ApiError {
  status: number;
  message?: string;
}
