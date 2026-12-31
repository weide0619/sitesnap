# SiteSnap architecture

1. The production service worker caches the application, PDF module and local fonts. The browser must complete the initial load before an offline visit.
2. IndexedDB stores jobs, units, photos and notes. A required photo is keyed by unit and view. Replacing a photo updates its slot in a transaction. Annotations use normalized coordinates so a scaled preview and PDF share the same geometry.
3. The browser renders the chosen language and measures the completed PDF against the selected byte limit. A smaller image allowance triggers another attempt when needed. An oversized file is withheld.
4. The ZIP snapshot transports editable job data and original media between browsers. Restoring a snapshot replaces the destination workspace after confirmation.

[Offline acceptance test and measured PDF sizes](engineering-decisions.md)
