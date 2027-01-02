# Planner accounting validation

- Explicit entry status determines whether an item is posted; a legacy ID supplies status only when the status field is missing.
- Duplicate identifiers are accepted only for identical entries, regardless of field serialization order. Conflicting entries stop projections until the user resolves the conflict; existing data is not silently discarded.
- Cash calculations and backup validation preserve saved planned entries, goals and existing account names. The planner distinguishes posted cash from projected or expected receipts.
- The user-data API returns only supported planner datasets. Unknown dataset requests are rejected and other stored fields are not returned.

Tests use fictional entries. This change is an ordinary planner source revision; it introduces no connected banking feature or automatic bank refresh.
