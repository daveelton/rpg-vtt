# Making a room with 3D Builds

Read [making-rooms.md](making-rooms.md) first. Then follow 3D Builds' own instructions for how to model. This only adds:

- Nobody will build the room, so there is no need to ask how it will be made.
- Put the main floor at height 0, even upstairs. The app raises it.
- Put each door leaf on a joint.
- Give parts their true materials. Figures push through fern, foliage, leaves and grass, and nothing else.

**Hand back:**

- Each room's fully built design, exported as JSON (the `built 1` format, which has every part's mesh, colour, material and joints).
- Which doors meet, by room and joint name, and the height of any upper storey.
- Any map tokens, as a list: the room, a name, and its x, y and z in metres in that room. They can't go in the model, as the export drops anything that isn't solid.
