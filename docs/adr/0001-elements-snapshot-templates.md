# Elements copy their Templates instead of linking to them

When an Element starts using a Template, it gets its own editable copy of the Template's Fields and Facts. Later edits to the Template don't reach Elements that already use it. The Element still records that it uses the Template, which is what Template-typed Fields check against. We chose this over a live link so that editing a Template never silently changes or deletes values on existing Elements, and so each Element is free to diverge from its Templates.

## Consequences

- There is no way to pull later Template changes into an Element yet. Re-applying a Template is a possible future feature.
- Each copied Field and Fact remembers which Template it came from, so clashing names can be shown as *Wizard-Power*.
