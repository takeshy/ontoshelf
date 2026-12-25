---
type: Ontology
title: "OntoShelf assistant actions"
---

# OntoShelf assistant actions

The local assistants classify the current turn again after a tool returns. Only a single entailed action may run, and the runtime must offer it. The `website_` classes use the runtime's tool names.

| Role | What the agent can do |
| --- | --- |
| Guide | Search the board using the visitor's conditions. |
| Asker | Check listed facts locally. For facts held by gatherings, prepare the request, ask pending recipients together (`ask_gatherings`) and show the answers. |
| Relay | Pass the prepared sentence to its one peer (`forward_request`). |
| Provider | Read public session facts for a fixed request. |
| Gathering | Help a visitor on the gathering's own page. Only this role can start an application. |

The [routing code](../routing.ts) supplies the agent's role and the intent read from the visitor's words. For a join question, `conditions` means the visitor has given at least one condition the page can check. Only a successful preparation gives a complete list of recipients. A reply, refusal or failed attempt finishes that recipient. The list must be nonempty and closed before all replies can be shown. A new user message starts a new turn.

Edit the JSON-LD below and run `npm test` and `npm run build`. The JSON block is a separate test world. You can also check it with `npx onto-ts test shared/rules/assistant.md`.

```jsonld
{
  "@context": {
    "owl": "http://www.w3.org/2002/07/owl#",
    "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
    "xsd": "http://www.w3.org/2001/XMLSchema#",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "dct": "http://purl.org/dc/terms/",
    "onto": "https://github.com/takeshy/onto-ts#",
    "ex": {"@id":"https://ontoshelf.example/assistant#","@prefix":true}
  },
  "@graph": [
    {"@id":"https://ontoshelf.example/assistant#","@type":"owl:Ontology","dct:title":"OntoShelf assistant actions"},
    {
      "@id": "ex:source/guide",
      "@type": "dct:BibliographicResource",
      "dct:identifier": "guide",
      "dct:title": "Board tools",
      "dct:references": "https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts"
    },
    {
      "@id": "ex:source/ask",
      "@type": "dct:BibliographicResource",
      "dct:identifier": "ask",
      "dct:title": "Who can answer and how to ask",
      "dct:references": "https://github.com/takeshy/ontoshelf/blob/main/docs/flows/ask.md"
    },
    {
      "@id": "ex:source/group",
      "@type": "dct:BibliographicResource",
      "dct:identifier": "group",
      "dct:title": "Gathering tools",
      "dct:references": "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/agentic.ts"
    },
    {"@id":"ex:intent","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:string"}},
    {"@id":"ex:initial","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {"@id":"ex:conditions","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {"@id":"ex:fixedRequest","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {"@id":"ex:recipients","@type":"owl:ObjectProperty","onto:multiple":true},
    {"@id":"ex:displayed","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {"@id":"ex:finished","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {
      "@id": "ex:Turn",
      "@type": "owl:Class",
      "onto:property": [
        {"@id":"ex:intent"},
        {"@id":"ex:initial"},
        {"@id":"ex:conditions"},
        {"@id":"ex:fixedRequest"},
        {"@id":"ex:recipients"},
        {"@id":"ex:displayed"}
      ]
    },
    {"@id":"ex:Guide","@type":"owl:Class","rdfs:subClassOf":[{"@id":"ex:Turn"}]},
    {"@id":"ex:Asker","@type":"owl:Class","rdfs:subClassOf":[{"@id":"ex:Turn"}]},
    {"@id":"ex:Relay","@type":"owl:Class","rdfs:subClassOf":[{"@id":"ex:Turn"}]},
    {"@id":"ex:Provider","@type":"owl:Class","rdfs:subClassOf":[{"@id":"ex:Turn"}]},
    {"@id":"ex:Gathering","@type":"owl:Class","rdfs:subClassOf":[{"@id":"ex:Turn"}]},
    {"@id":"ex:Recipient","@type":"owl:Class","onto:property":[{"@id":"ex:finished"}]},
    {
      "@id": "ex:Initial",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:initial"},"owl:hasValue":true}
    },
    {
      "@id": "ex:ListedOnBoard",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:unionOf": {
          "@list": [
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"which_one_suits"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"things_to_bring"}
          ]
        }
      }
    },
    {
      "@id": "ex:KnownByGathering",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:unionOf": {
          "@list": [
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"seats_or_applicants"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"past_sessions"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"one_topic"}
          ]
        }
      }
    },
    {
      "@id": "ex:website_search_groups",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/guide"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Guide"},
            {"@id":"ex:Initial"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"search"}
          ]
        }
      }
    },
    {
      "@id": "ex:website_judge_candidates",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {"@list":[{"@id":"ex:Asker"},{"@id":"ex:Initial"},{"@id":"ex:ListedOnBoard"}]}
      }
    },
    {
      "@id": "ex:website_prepare_question",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {"@list":[{"@id":"ex:Asker"},{"@id":"ex:Initial"},{"@id":"ex:KnownByGathering"}]}
      }
    },
    {
      "@id": "ex:Prepared",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Asker"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:initial"},"owl:hasValue":false},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:displayed"},"owl:hasValue":false},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:recipients"},"owl:someValuesFrom":{"@id":"ex:Recipient"}}
          ]
        }
      }
    },
    {
      "@id": "ex:Pending",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [{"@id":"ex:Recipient"},{"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:finished"},"owl:hasValue":false}]
        }
      }
    },
    {
      "@id": "ex:Settled",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [{"@id":"ex:Recipient"},{"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:finished"},"owl:hasValue":true}]
        }
      }
    },
    {
      "@id": "ex:ask_gatherings",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Prepared"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:recipients"},"owl:someValuesFrom":{"@id":"ex:Pending"}}
          ]
        }
      }
    },
    {
      "@id": "ex:website_show_answers",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Prepared"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:recipients"},"owl:allValuesFrom":{"@id":"ex:Settled"}}
          ]
        }
      }
    },
    {
      "@id": "ex:forward_request",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Relay"},
            {"@id":"ex:Initial"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:fixedRequest"},"owl:hasValue":true}
          ]
        }
      }
    },
    {
      "@id": "ex:PublicFacts",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [{"@id":"ex:Provider"},{"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:fixedRequest"},"owl:hasValue":true}]
        }
      }
    },
    {
      "@id": "ex:SessionDetails",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/group"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Gathering"},
            {
              "@type": "owl:Class",
              "owl:unionOf": {
                "@list": [
                  {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"dates_or_details"},
                  {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"which_session_covered_a_topic"}
                ]
              }
            }
          ]
        }
      }
    },
    {
      "@id": "ex:website_get_event_facts",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/group"},{"@id":"ex:source/ask"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Initial"},
            {"@type":"owl:Class","owl:unionOf":{"@list":[{"@id":"ex:PublicFacts"},{"@id":"ex:SessionDetails"}]}}
          ]
        }
      }
    },
    {
      "@id": "ex:website_get_minutes",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/group"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Gathering"},
            {"@id":"ex:Initial"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"what_happened_in_it"}
          ]
        }
      }
    },
    {
      "@id": "ex:website_get_participation",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/group"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Gathering"},
            {"@id":"ex:Initial"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"who_takes_part"}
          ]
        }
      }
    },
    {
      "@id": "ex:JoinQuestion",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/group"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Gathering"},
            {"@id":"ex:Initial"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"can_i_join"}
          ]
        }
      }
    },
    {
      "@id": "ex:website_check_application",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/group"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [{"@id":"ex:JoinQuestion"},{"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:conditions"},"owl:hasValue":false}]
        }
      }
    },
    {
      "@id": "ex:website_check_match",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/group"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [{"@id":"ex:JoinQuestion"},{"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:conditions"},"owl:hasValue":true}]
        }
      }
    },
    {
      "@id": "ex:website_apply_to_event",
      "@type": "owl:Class",
      "dct:source": [{"@id":"ex:source/group"}],
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {"@id":"ex:Gathering"},
            {"@id":"ex:Initial"},
            {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:intent"},"owl:hasValue":"apply"}
          ]
        }
      }
    }
  ]
}
```

```json
{
  "individuals": {
    "search": {"types":["Guide"],"values":{"initial":true,"intent":"search"}},
    "seats": {"types":["Asker"],"values":{"initial":true,"intent":"seats_or_applicants"}},
    "fit": {"types":["Asker"],"values":{"initial":true,"intent":"which_one_suits"}},
    "bring": {"types":["Asker"],"values":{"initial":true,"intent":"things_to_bring"}},
    "past": {"types":["Asker"],"values":{"initial":true,"intent":"past_sessions"}},
    "topic": {"types":["Asker"],"values":{"initial":true,"intent":"one_topic"}},
    "missing": {"types":["Asker"],"values":{"initial":true}},
    "waiting": {"types":["Recipient"],"values":{"finished":false}},
    "done": {"types":["Recipient"],"values":{"finished":true}},
    "partial": {
      "types": ["Asker"],
      "values": {"initial":false,"displayed":false,"recipients":["done","waiting"]},
      "closed": ["recipients"]
    },
    "complete": {"types":["Asker"],"values":{"initial":false,"displayed":false,"recipients":["done"]},"closed":["recipients"]},
    "empty": {"types":["Asker"],"values":{"initial":false,"displayed":false,"recipients":[]},"closed":["recipients"]},
    "open": {"types":["Asker"],"values":{"initial":false,"displayed":false,"recipients":["done"]}},
    "shown": {"types":["Asker"],"values":{"initial":false,"displayed":true,"recipients":["done"]},"closed":["recipients"]},
    "pass": {"types":["Relay"],"values":{"initial":true,"fixedRequest":true}},
    "invalid": {"types":["Relay"],"values":{"initial":true,"fixedRequest":false}},
    "read": {"types":["Provider"],"values":{"initial":true,"fixedRequest":true}},
    "unprepared": {"types":["Provider"],"values":{"initial":true,"fixedRequest":false}},
    "details": {"types":["Gathering"],"values":{"initial":true,"intent":"dates_or_details"}},
    "covered": {"types":["Gathering"],"values":{"initial":true,"intent":"which_session_covered_a_topic"}},
    "minutes": {"types":["Gathering"],"values":{"initial":true,"intent":"what_happened_in_it"}},
    "people": {"types":["Gathering"],"values":{"initial":true,"intent":"who_takes_part"}},
    "accept": {"types":["Gathering"],"values":{"initial":true,"intent":"can_i_join","conditions":false}},
    "match": {"types":["Gathering"],"values":{"initial":true,"intent":"can_i_join","conditions":true}},
    "apply": {"types":["Gathering"],"values":{"initial":true,"intent":"apply"}}
  },
  "expected": {
    "search": {"website_search_groups":"entailed"},
    "seats": {"website_prepare_question":"entailed","website_judge_candidates":"refuted"},
    "fit": {"website_judge_candidates":"entailed","website_prepare_question":"refuted"},
    "bring": {"ListedOnBoard":"entailed","KnownByGathering":"refuted","website_judge_candidates":"entailed"},
    "past": {"ListedOnBoard":"refuted","KnownByGathering":"entailed","website_prepare_question":"entailed"},
    "topic": {"KnownByGathering":"entailed","website_prepare_question":"entailed"},
    "missing": {"website_prepare_question":"unknown","website_judge_candidates":"unknown"},
    "waiting": {"Pending":"entailed","Settled":"refuted"},
    "done": {"Pending":"refuted","Settled":"entailed"},
    "partial": {"ask_gatherings":"entailed","website_show_answers":"refuted"},
    "complete": {"ask_gatherings":"refuted","website_show_answers":"entailed"},
    "empty": {"website_show_answers":"refuted"},
    "open": {"Prepared":"entailed","website_show_answers":"unknown"},
    "shown": {"Initial":"refuted","Prepared":"refuted","ask_gatherings":"refuted","website_show_answers":"refuted"},
    "pass": {"forward_request":"entailed"},
    "invalid": {"forward_request":"refuted"},
    "read": {"PublicFacts":"entailed","website_get_event_facts":"entailed"},
    "unprepared": {"PublicFacts":"refuted","website_get_event_facts":"unknown"},
    "details": {"Initial":"entailed","SessionDetails":"entailed","website_get_event_facts":"entailed"},
    "covered": {"SessionDetails":"entailed","website_get_event_facts":"entailed"},
    "minutes": {"website_get_minutes":"entailed"},
    "people": {"website_get_participation":"entailed"},
    "accept": {"JoinQuestion":"entailed","website_check_application":"entailed","website_check_match":"refuted","website_apply_to_event":"refuted"},
    "match": {"website_check_match":"entailed","website_check_application":"refuted"},
    "apply": {"JoinQuestion":"refuted","website_apply_to_event":"entailed"}
  }
}
```
