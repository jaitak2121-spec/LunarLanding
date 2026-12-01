# Lunar South Pole site and visibility screening

The South Pole planner compares five reference points listed in NASA’s Lunar Surface Data Book. It combines measured LRO laser altimetry with JPL’s modeled positions of the Sun and Earth. Its 744 hourly samples span 1–31 December 2026 UTC. The 3D Moon lab remains a separate controlled flight benchmark. [NASA site coordinates, table A2.1-1](https://ntrs.nasa.gov/citations/20250002845) · [NASA LOLA dataset](https://pgda.gsfc.nasa.gov/products/90) · [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/)

## Results for December 2026

At the default settings, **Connecting Ridge** scored highest because of continuous sampled solar visibility and more low-slope terrain than the next-ranked site. **de Gerlache Rim 1** provided the longest modeled joint window at 346 hourly samples. Haworth had the greatest fraction of low-slope samples, while its modeled terrain reduced joint visibility from 319 hours above a 0° horizon to 49 hours above the actual terrain horizon.

| Site | ≤8° (%) | Sun (h) | Earth (h) | Both (h) | Longest (h) | Flat horizon both (h) | Score | First place (%) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Connecting Ridge | 45.7 | 744 | 318 | 318 | 318 | 286 | 63.96 | 65.2 |
| de Gerlache Rim 1 | 21.0 | 677 | 349 | 349 | 346 | 313 | 51.97 | 10.6 |
| Haworth | 77.8 | 208 | 236 | 49 | 49 | 319 | 48.83 | 24.2 |
| Nobile Rim 1 | 17.3 | 251 | 211 | 96 | 94 | 417 | 25.81 | 0.0 |
| Shackleton Rim | 0.0 | 198 | 0 | 0 | 0 | 291 | 9.31 | 0.0 |

The score uses weights of 40% terrain, 35% solar visibility and 25% Earth visibility. The robustness sweep evaluates all 66 weight triples in 10-point increments at slope limits of 5°, 8°, and 12°. First-place shares describe these 198 choices. Tied sites split credit. [Generated atlas with raw site and hourly values](lunar/polar_data/atlas.json)

## Methods and checks

1. **Terrain.** Read the 320 m overview embedded in the LOLA 80 m/pixel GeoTIFF. Project the site coordinates into the South Polar stereographic grid and bilinearly sample elevations. Compute slopes by finite differences in the projected plane and count samples at or below the threshold inside a 1.6 km radius.
2. **Skyline.** Trace great-circle bearings once per degree and sample every 320 m out to 150 km. Convert each sample to local elevation with its radial height and spherical curvature. Use the highest angle on each ray at a 2 m observer height.
3. **Visibility.** For each site, query JPL Horizons for hourly apparent azimuth and elevation of the Sun and Earth centers from a lunar surface observer. Compare each elevation with the skyline interpolated at its azimuth. Count consecutive joint-visible samples and compare against an elevation-only 0° horizon. The bundled records include all query URLs and hashes of the retrieved JPL responses.
4. **Validation.** Automated checks compare the ray model with an independent flat-sphere calculation, check all 7,440 Sun and Earth samples for finite values and internally consistent skyline interpolation, and check visibility flags against the exported CSV. A separate NumPy calculation reproduces the report from the same source arrays used by the browser.
5. **Neural surrogate.** Hold out 72 of 360 bearings per site and train a 433-parameter network per site on the remainder. Its mean absolute error on the 360 withheld values was 0.0368°, versus 0.0139° for periodic linear interpolation. This test measures missing-bearing interpolation at known sites. The planner uses the terrain skyline.

## Reproduce the study

The report and app run from the bundled atlas. Regenerating the terrain maps and hourly values uses the source GeoTIFF and JPL Horizons. Cached query responses are reused on subsequent runs.

```sh
uv run --locked python -m lunar.polar_report
curl --fail --location https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/LDEM_80S_80MPP_ADJ.TIF -o lunar-dem.tif
uv run --locked python -m lunar.polar_build lunar-dem.tif --cache /tmp/lunar-horizons
```

The generator reads the embedded overview, so it only needs the first 13,272,001 bytes of this cloud-optimized TIFF. Use `curl --range 0-13272000` to retrieve just that prefix. The **Download hourly data (CSV)** button exports the full December time series for the selected site.

## Scope

The 320 m grid averages fine features that can determine lander-scale slope and shadowing. The sample date window, 2 m observer height, body centers, and horizon cutoff affect these results. Visibility percentages count hourly samples and cannot locate transitions within an hour. The model omits finite solar disk illumination and radio link budgets. The site scores are comparative research measures for the documented settings.
