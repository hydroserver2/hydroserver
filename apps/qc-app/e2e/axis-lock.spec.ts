/**
 * Lining up y axes of several plotted datastreams:
 *   - a locked axis pans with the primary axis by the same share of its range
 *   - double-clicking the axis of the same variable takes the primary scale
 */

import { expect, test, type Page } from '@playwright/test'
import { installMocks } from './support/mocks'
import { gotoHome, plotDatastreamById } from './support/app'
import {
  DATASTREAM_ID,
  DATASTREAM_ID_B,
  OBSERVED_PROP_ID,
  UNIT_ID,
  buildObservations,
  datastreams,
} from './support/fixtures'

type Range = [number, number]

/** The live range of `yaxis` and `yaxis2`. */
const yRanges = (page: Page) =>
  page.evaluate(() => {
    const gd = document.querySelector('[data-testid="main-plot"]') as any
    const range = (key: string) =>
      (gd?._fullLayout?.[key]?.range ?? []).map(Number) as [number, number]
    return { primary: range('yaxis'), second: range('yaxis2') }
  })

/** Where a range sits relative to `from`, in shares of `from`'s span. */
const shift = (from: Range, to: Range) => (to[0] - from[0]) / (from[1] - from[0])

/** Drag the middle strip of a y axis by `dy` pixels. */
async function dragAxis(page: Page, subplot: string, dy: number) {
  const strip = page.locator(`g.draglayer > g.${subplot} > rect.nsdrag`).first()
  const box = (await strip.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + dy, { steps: 8 })
  await page.mouse.up()
}

async function plotBoth(page: Page) {
  await gotoHome(page)
  await plotDatastreamById(page, DATASTREAM_ID)
  await plotDatastreamById(page, DATASTREAM_ID_B)
  await expect.poll(async () => (await yRanges(page)).second.length).toBe(2)
}

test.describe('y axis lock', () => {
  test('a locked axis pans with the primary axis', async ({ page }) => {
    await installMocks(page)
    await plotBoth(page)

    // Unlocked, the second axis stays put.
    let before = await yRanges(page)
    await dragAxis(page, 'xy', 60)
    await expect
      .poll(async () => shift(before.primary, (await yRanges(page)).primary))
      .not.toBe(0)
    expect((await yRanges(page)).second).toEqual(before.second)

    await page.getByTestId(`axis-lock-${DATASTREAM_ID_B}`).click()
    await expect(
      page.getByTestId(`axis-lock-${DATASTREAM_ID_B}`)
    ).toHaveAttribute('aria-pressed', 'true')

    before = await yRanges(page)
    await dragAxis(page, 'xy', 60)
    await expect
      .poll(async () => shift(before.primary, (await yRanges(page)).primary))
      .not.toBe(0)
    const after = await yRanges(page)
    const moved = shift(before.primary, after.primary)
    expect(shift(before.second, after.second)).toBeCloseTo(moved, 3)
    // Each axis keeps its own scale.
    expect(after.second[1] - after.second[0]).toBeCloseTo(
      before.second[1] - before.second[0],
      6
    )
  })

  test('double-clicking the axis of the same variable takes the primary scale', async ({
    page,
  }) => {
    const streamflow = datastreams.find((d) => d.id === DATASTREAM_ID)!
    const tenfold = buildObservations()
    tenfold.result = tenfold.result.map((v) => v * 10)
    await installMocks(page, {
      observationsById: { [DATASTREAM_ID_B]: tenfold },
      catalogOverrides: {
        [DATASTREAM_ID_B]: {
          observedPropertyId: OBSERVED_PROP_ID,
          observedProperty: streamflow.observedProperty,
          unitId: UNIT_ID,
          unit: streamflow.unit,
        },
      },
    })
    await plotBoth(page)

    const before = await yRanges(page)
    expect(before.second).not.toEqual(before.primary)

    const strip = page.locator('g.draglayer > g.xy2 > rect.nsdrag').first()
    await strip.dblclick()
    await expect
      .poll(async () => (await yRanges(page)).second)
      .toEqual(before.primary)
  })
})
