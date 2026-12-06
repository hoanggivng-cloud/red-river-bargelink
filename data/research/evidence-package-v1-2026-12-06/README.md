# Evidence package v1 (2026-12-06) - CANDIDATE, not approved

Created by TV2-DATA-17. Separate from every locked historical file. Does not modify source_registry.csv, param_catalog.csv, BASE, DATA-08, F5, Backend, coordinates or routes. No approval, no dataset.

- source_inventory.csv: 26 entries, URL, publisher, dates, UTC access time, quote (checked to occur in the evidence file), SHA-256.
- evidence/raw_tool_output/: 6 saved Firecrawl results (access time = timestamp in the original blob name).
- evidence/excerpts/: 4 verbatim excerpts copied from tool results (NOT raw HTTP captures; labelled as such inside each file).
- evidence/osm/: raw Nominatim JSON for 16 queries, written by this task on 2026-12-06 (see _query_log.json).
- cost_component_classification.csv, emission_conversion_readiness.csv, emission_formula_unit_check.md, coordinate_evidence_matrix.csv, parameter_source_mapping.csv, unverifiable_sources.csv.
- SHA256SUMS: hashes of every file in the package.

Limits: C01-C04a values come from repo evidence that was not re-opened in this task. OSM is crowd-sourced; bbox/centroid are region evidence only.
