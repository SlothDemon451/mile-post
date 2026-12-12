# Weather map

The weather map is a single MapLibre custom layer (`frontend/src/map/heatmapLayer.ts`). The backend sends every hour at once, and the GPU interpolates in space and in time, so the time slider never waits for the network.

## The grid

`backend/planner/domain/heatmap.py` builds a latitude/longitude grid over the area within 50 km of any route. It picks the cell size so the corridor fits in 150 to 300 cells, using more cells when the checkpoints leave more of the weather budget, and never goes below 0.1°. Cells outside the corridor are not fetched.

Each grid cell gets 49 hourly values, from the departure hour to 48 hours later, for five layers:

| Layer | Byte value |
| --- | --- |
| risk | risk index × 50 |
| wind | mph × 3 |
| rain | in/hr × 120 |
| snow | in/hr × 60 |
| mask | 255 has a forecast, 128 in the corridor without one, 0 outside |

The risk index is the risk level plus the position inside its band, so its whole part is always the level from the table. Each layer is one base64 string of `49 × rows × cols` bytes. An 800-mile trip comes to about 37,000 bytes per layer.

## On the GPU

`texels.ts` turns the selected layer and the mask into one RGBA texel per cell and hour:

- R: the value where there is a forecast, otherwise 0
- G: 255 where there is a forecast
- B: 255 inside the corridor without a forecast

These become a `cols × rows × 49` 3D texture with linear filtering. Because R is already multiplied by G, `R / G` after filtering is the average of the neighbouring cells that have a forecast: missing cells don't pull the value towards zero. Where B wins, the cell is drawn with grey stripes for "no forecast", never as calm weather.

The layer draws one rectangle covering the grid. The fragment shader converts each pixel's Mercator position back to longitude and latitude, so the grid lines up with the basemap at any latitude.

**Space.** A plain linear read shows the grid as squares. The shader interpolates over 4×4 cells with a Catmull-Rom spline instead. It passes through every cell's value, so a one-cell storm peak still shows its level, and the result is clamped to the four nearest cells so it never overshoots into a band no cell has. The edge of the grid fades out over two cells.

**Time.** `u_time` puts the slider's hour on the texture's third axis. The hardware blends the two neighbouring hours, so dragging between 14:00 and 15:00 moves smoothly. Moving the slider or pressing Play only changes this one uniform and asks MapLibre to repaint.

**Colour.** The risk layer uses the five risk colours, with the colour changing where the whole part of the index changes, which is exactly the table's thresholds. To keep outlines from looking jagged, the colour blends across the one pixel below each edge, so any value at or above a threshold still gets its band's full colour. The wind, rain and snow layers use six-stop ramps whose colour changes also sit on the table's thresholds.

The texture is uploaded again only when a new plan arrives or the layer changes. Decoded layers are cached, so switching back to a layer doesn't decode it again.

## Cost

For an 800-mile trip (36 × 21 cells), the texture is 148 KB. Measured in Chrome, a slider move costs about 0.04 ms of main-thread work and makes no network requests.

The map is an overview. Checkpoint levels and the recommendation come from the forecast values at each checkpoint, not from the interpolated map.
