---
type: llm
focus: trace
weight: 1
---

If the data layer is empty, it is reloaded with a single graph:extract-data followed by graph:load -- --graph data, with no other load running at the same time.
