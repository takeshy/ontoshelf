# Subject vocabulary

- `subjects.tsv`: the classification, written by hand. Two broad levels cover every field. Finer topics exist for the demo fields only: computing, languages and music. The operator adds others when an organizer asks.
- `wikidata.json`: names in other languages, from [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) (CC0).
- `subjects.json`: built from both by `npm run vocab:wikidata`. Add `-- --fetch` to read Wikidata again.

The order of the two broad levels takes the main classes of the Universal Decimal Classification as its model. No text or class number of the UDC Summary is copied here, because since 2026 it is under [CC BY-NC 4.0](https://udcsummary.info/about.htm), which rules out commercial use.
