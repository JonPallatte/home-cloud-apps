# Fish Monitor

Water parameter and camera-based activity monitoring for a discus aquarium.

## Water parameters

Temperature, pH, ORP, TDS, EC, salt, CF, and "Proportion" (unclear what
this specific Tuya field represents - tracked as a plain reading either
way). Temperature and pH get colored safe-range bands, cross-checked
against several independent discus-care sources - every one of them
converges on roughly the same range and specifically emphasizes that
*stability* matters more than hitting an exact number. The rest don't
have an established, citable discus-specific target range, so they're
shown as plain readings and trend charts only - no fabricated safe/unsafe
coloring for parameters that don't have a real one to check against.

## Activity level (camera-based)

This is a crude motion proxy, not a validated swim-pattern health
classifier. It fetches a snapshot from a configured Home Assistant camera
entity every 60 seconds, downsamples it to a coarse 32x24 brightness
grid, and compares that grid to the previous sample - more change between
frames means more movement happened in the tank, nothing more specific
than that. It cannot identify an individual fish, diagnose illness, or
tell a healthy fish from a filter current moving a plant. Use it to
eyeball a trend alongside the water parameters, not as automated
diagnosis - genuine swim-pattern health classification would need a
trained model and real aquaculture expertise, neither of which this
provides.

Needs a camera entity that actually supports HA's snapshot API
(`camera_proxy`) - some WebRTC-only cameras return a blank placeholder
instead of a real image, in which case the activity chart will never
show real data.

## Everything else

Same conventions as the other add-ons in this family: searchable entity
pickers rather than guessed auto-fill (no standard naming convention
exists for Tuya water sensors or cameras), rolling time-series history
rather than a single daily total (these parameters matter as a stability
picture), and full export/restore backed in from the start.
