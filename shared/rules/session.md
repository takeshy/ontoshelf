---
type: Ontology
title: "OntoShelf session rules"
---

# OntoShelf session rules

This file is where the rules live. `shared/judge.ts` reads the `jsonld` block below, so a change here changes the result on the site. Edit it by hand or in onto-ts Studio (`npx onto-ts-studio`), then test it:

    npx onto-ts test shared/rules/session.md --coverage

- **MatchesRequest**: does this session fit what the visitor asked for?
- **AcceptedApplication**: can this visitor take a regular seat?
- **WaitlistApplication**: can they join the waiting list? A full session must still be taking applications and allow waiting.
- **PresenterApplication**: can they present? Until the start, an invitation reserves a place even after the deadline. Otherwise an open presenter place and an open deadline are both required. An attendee or a visitor on the waiting list can switch to presenting.

Each application refers to exactly one session. The runtime closes that link.

`Level` lists every level a session can have. A test with any other level is an error.

Every result is entailed (fits), refuted (does not fit) or unknown (a fact is missing).

## What the code puts in

What a visitor wants and has are facts, not rules: the languages and levels they want are `WantedLanguage` and `WantedLevel`, and the items they have are `OwnedItem`. The subject is the exception, because subjects are a vocabulary with broader and narrower terms. `programming` in `SubjectFits` is an example. For each visitor, the code

- puts their own subject in `SubjectFits`, and the full list of subjects in place of the three here
- leaves out of `MatchesRequest` each condition they did not name
- uses `NotFull` as `HasSeats` when the organizer shows only whether a session is full, and leaves the seats out on the board, which does not know them.

Times are compared before the rules run, in `shared/facts.ts`: `deadlinePassed` and `scheduleClash` arrive as facts.

The `json` blocks are tests: facts, and the results expected from them.

```jsonld
{
  "@context": {
    "owl": "http://www.w3.org/2002/07/owl#",
    "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
    "xsd": "http://www.w3.org/2001/XMLSchema#",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "dct": "http://purl.org/dc/terms/",
    "onto": "https://github.com/takeshy/onto-ts#",
    "ex": {
      "@id": "https://ontoshelf.example/ns#",
      "@prefix": true
    }
  },
  "@graph": [
    {
      "@id": "https://ontoshelf.example/ns#",
      "@type": "owl:Ontology",
      "dct:title": "OntoShelf session rules"
    },
    {
      "@id": "ex:vocab/subjects",
      "@type": "skos:ConceptScheme"
    },
    {
      "@id": "ex:vocab/subjects/programming",
      "@type": "skos:Concept",
      "skos:inScheme": {
        "@id": "ex:vocab/subjects"
      },
      "skos:prefLabel": "Programming"
    },
    {
      "@id": "ex:vocab/subjects/typescript",
      "@type": "skos:Concept",
      "skos:inScheme": {
        "@id": "ex:vocab/subjects"
      },
      "skos:prefLabel": "TypeScript",
      "skos:broader": [
        {
          "@id": "ex:vocab/subjects/programming"
        }
      ]
    },
    {
      "@id": "ex:vocab/subjects/jazz",
      "@type": "skos:Concept",
      "skos:inScheme": {
        "@id": "ex:vocab/subjects"
      },
      "skos:prefLabel": "Jazz"
    },
    {
      "@id": "ex:seatsLeft",
      "@type": [
        "owl:DatatypeProperty",
        "owl:FunctionalProperty"
      ],
      "rdfs:range": {
        "@id": "xsd:integer"
      }
    },
    {
      "@id": "ex:full",
      "@type": [
        "owl:DatatypeProperty",
        "owl:FunctionalProperty"
      ],
      "rdfs:range": {
        "@id": "xsd:boolean"
      }
    },
    {
      "@id": "ex:deadlinePassed",
      "@type": [
        "owl:DatatypeProperty",
        "owl:FunctionalProperty"
      ],
      "rdfs:range": {
        "@id": "xsd:boolean"
      }
    },
    {
      "@id": "ex:subject",
      "@type": "owl:ObjectProperty",
      "onto:vocabulary": {
        "@id": "ex:vocab/subjects"
      },
      "onto:multiple": true
    },
    {
      "@id": "ex:language",
      "@type": "owl:ObjectProperty",
      "onto:multiple": true
    },
    {
      "@id": "ex:level",
      "@type": "owl:ObjectProperty",
      "rdfs:range": {
        "@id": "ex:Level"
      },
      "onto:multiple": true
    },
    {
      "@id": "ex:requires",
      "@type": "owl:ObjectProperty",
      "onto:multiple": true
    },
    {
      "@id": "ex:scheduleClash",
      "@type": [
        "owl:DatatypeProperty",
        "owl:FunctionalProperty"
      ],
      "rdfs:range": {
        "@id": "xsd:boolean"
      }
    },
    {
      "@id": "ex:event",
      "@type": "owl:ObjectProperty",
      "onto:multiple": true
    },
    {
      "@id": "ex:duplicate",
      "@type": [
        "owl:DatatypeProperty",
        "owl:FunctionalProperty"
      ],
      "rdfs:range": {
        "@id": "xsd:boolean"
      }
    },
    {"@id":"ex:waitingEnabled","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {"@id":"ex:started","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {"@id":"ex:presenterAvailable","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {"@id":"ex:invited","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {"@id":"ex:presenting","@type":["owl:DatatypeProperty","owl:FunctionalProperty"],"rdfs:range":{"@id":"xsd:boolean"}},
    {
      "@id": "ex:Event",
      "@type": "owl:Class",
      "onto:property": [
        {"@id":"ex:waitingEnabled"},
        {"@id":"ex:started"},
        {"@id":"ex:presenterAvailable"},
        {
          "@id": "ex:seatsLeft"
        },
        {
          "@id": "ex:full"
        },
        {
          "@id": "ex:deadlinePassed"
        },
        {
          "@id": "ex:subject"
        },
        {
          "@id": "ex:language"
        },
        {
          "@id": "ex:level"
        },
        {
          "@id": "ex:requires"
        },
        {
          "@id": "ex:scheduleClash"
        }
      ]
    },
    {
      "@id": "ex:Application",
      "@type": "owl:Class",
      "onto:property": [
        {"@id":"ex:invited"},
        {"@id":"ex:presenting"},
        {
          "@id": "ex:event"
        },
        {
          "@id": "ex:duplicate"
        }
      ]
    },
    {
      "@id": "ex:WantedLanguage",
      "@type": "owl:Class"
    },
    {
      "@id": "ex:OwnedItem",
      "@type": "owl:Class"
    },
    {
      "@id": "ex:HasSeats",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:seatsLeft"
        },
        "owl:someValuesFrom": {
          "@type": "rdfs:Datatype",
          "owl:onDatatype": {
            "@id": "xsd:integer"
          },
          "owl:withRestrictions": {
            "@list": [
              {
                "xsd:minInclusive": 1
              }
            ]
          }
        }
      }
    },
    {
      "@id": "ex:NotFull",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:full"
        },
        "owl:hasValue": false
      }
    },
    {
      "@id": "ex:BeforeDeadline",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:deadlinePassed"
        },
        "owl:hasValue": false
      }
    },
    {
      "@id": "ex:FirstApplication",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:duplicate"
        },
        "owl:hasValue": false
      }
    },
    {
      "@id": "ex:SubjectFits",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:subject"
        },
        "owl:hasValue": {
          "@id": "ex:vocab/subjects/programming"
        },
        "onto:includeNarrower": true
      }
    },
    {
      "@id": "ex:LanguageFits",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:language"
        },
        "owl:someValuesFrom": {
          "@id": "ex:WantedLanguage"
        }
      }
    },
    {
      "@id": "ex:LevelFits",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:level"
        },
        "owl:someValuesFrom": {
          "@id": "ex:WantedLevel"
        }
      }
    },
    {
      "@id": "ex:RequirementsMet",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:requires"
        },
        "owl:allValuesFrom": {
          "@id": "ex:OwnedItem"
        }
      }
    },
    {
      "@id": "ex:FitsSchedule",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Restriction",
        "owl:onProperty": {
          "@id": "ex:scheduleClash"
        },
        "owl:hasValue": false
      }
    },
    {
      "@id": "ex:OpenEvent",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {
              "@id": "ex:HasSeats"
            },
            {
              "@id": "ex:BeforeDeadline"
            }
          ]
        }
      }
    },
    {
      "@id": "ex:AcceptedApplication",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {
              "@type": "owl:Restriction",
              "owl:onProperty": {
                "@id": "ex:event"
              },
              "owl:someValuesFrom": {
                "@id": "ex:OpenEvent"
              }
            },
            {
              "@id": "ex:FirstApplication"
            }
          ]
        }
      }
    },
    {
      "@id": "ex:WaitingOpen", "@type": "owl:Class",
      "owl:equivalentClass": {"@type":"owl:Class","owl:intersectionOf":{"@list":[
        {"@type":"owl:Class","owl:complementOf":{"@id":"ex:HasSeats"}},
        {"@id":"ex:BeforeDeadline"},
        {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:waitingEnabled"},"owl:hasValue":true}
      ]}}
    },
    {
      "@id": "ex:WaitlistApplication", "@type": "owl:Class",
      "owl:equivalentClass": {"@type":"owl:Class","owl:intersectionOf":{"@list":[
        {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:event"},"owl:someValuesFrom":{"@id":"ex:WaitingOpen"}},
        {"@id":"ex:FirstApplication"}
      ]}}
    },
    {
      "@id": "ex:BeforeStart", "@type": "owl:Class",
      "owl:equivalentClass": {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:started"},"owl:hasValue":false}
    },
    {
      "@id": "ex:PublicPresenterSlot", "@type": "owl:Class",
      "owl:equivalentClass": {"@type":"owl:Class","owl:intersectionOf":{"@list":[
        {"@id":"ex:BeforeDeadline"},
        {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:presenterAvailable"},"owl:hasValue":true}
      ]}}
    },
    {
      "@id": "ex:PresenterApplication", "@type": "owl:Class",
      "owl:equivalentClass": {"@type":"owl:Class","owl:intersectionOf":{"@list":[
        {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:presenting"},"owl:hasValue":false},
        {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:event"},"owl:someValuesFrom":{"@id":"ex:BeforeStart"}},
        {"@type":"owl:Class","owl:unionOf":{"@list":[
          {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:invited"},"owl:hasValue":true},
          {"@type":"owl:Restriction","owl:onProperty":{"@id":"ex:event"},"owl:someValuesFrom":{"@id":"ex:PublicPresenterSlot"}}
        ]}}
      ]}}
    },
    {
      "@id": "ex:MatchesRequest",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:intersectionOf": {
          "@list": [
            {
              "@id": "ex:OpenEvent"
            },
            {
              "@id": "ex:SubjectFits"
            },
            {
              "@id": "ex:LanguageFits"
            },
            {
              "@id": "ex:LevelFits"
            },
            {
              "@id": "ex:RequirementsMet"
            },
            {
              "@id": "ex:FitsSchedule"
            }
          ]
        }
      }
    },
    {
      "@id": "ex:level_beginner",
      "@type": "owl:NamedIndividual"
    },
    {
      "@id": "ex:level_intermediate",
      "@type": "owl:NamedIndividual"
    },
    {
      "@id": "ex:level_advanced",
      "@type": "owl:NamedIndividual"
    },
    {
      "@type": "owl:AllDifferent",
      "owl:distinctMembers": {
        "@list": [
          {
            "@id": "ex:level_beginner"
          },
          {
            "@id": "ex:level_intermediate"
          },
          {
            "@id": "ex:level_advanced"
          }
        ]
      }
    },
    {
      "@id": "ex:Level",
      "@type": "owl:Class",
      "owl:equivalentClass": {
        "@type": "owl:Class",
        "owl:oneOf": {
          "@list": [
            {
              "@id": "ex:level_beginner"
            },
            {
              "@id": "ex:level_intermediate"
            },
            {
              "@id": "ex:level_advanced"
            }
          ]
        }
      }
    },
    {
      "@id": "ex:WantedLevel",
      "@type": "owl:Class",
      "rdfs:subClassOf": [
        {
          "@id": "ex:Level"
        }
      ]
    }
  ]
}
```

```json
{
  "individuals": {
    "all_fit": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "nothing_to_bring": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "no_seats": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 0,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "seats_not_given": {
      "types": [
        "Event"
      ],
      "values": {
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "deadline_passed": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": true,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "deadline_not_given": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "other_subject": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "jazz"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "other_language": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_ja"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "language_not_given": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "level",
        "requires"
      ]
    },
    "other_level": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_advanced"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "level_not_given": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "requires"
      ]
    },
    "item_visitor_lacks": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop",
          "camera"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "item_not_answered": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop",
          "notebook"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "items_not_given": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "scheduleClash": false
      },
      "closed": [
        "language",
        "level"
      ]
    },
    "clashes_with_plans": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ],
        "scheduleClash": true
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "time_not_given": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false,
        "subject": [
          "typescript"
        ],
        "language": [
          "lang_en"
        ],
        "level": [
          "level_beginner"
        ],
        "requires": [
          "laptop"
        ]
      },
      "closed": [
        "language",
        "level",
        "requires"
      ]
    },
    "laptop": {
      "types": [
        "OwnedItem"
      ]
    },
    "camera": {
      "notTypes": [
        "OwnedItem"
      ]
    },
    "notebook": {},
    "lang_en": {
      "types": [
        "WantedLanguage"
      ]
    },
    "lang_ja": {
      "notTypes": [
        "WantedLanguage"
      ]
    },
    "level_beginner": {
      "types": [
        "WantedLevel"
      ]
    },
    "level_intermediate": {
      "notTypes": [
        "WantedLevel"
      ]
    },
    "level_advanced": {
      "notTypes": [
        "WantedLevel"
      ]
    }
  },
  "expected": {
    "all_fit": {
      "MatchesRequest": "entailed"
    },
    "nothing_to_bring": {
      "MatchesRequest": "entailed"
    },
    "no_seats": {
      "MatchesRequest": "refuted"
    },
    "seats_not_given": {
      "MatchesRequest": "unknown"
    },
    "deadline_passed": {
      "MatchesRequest": "refuted"
    },
    "deadline_not_given": {
      "MatchesRequest": "unknown"
    },
    "other_subject": {
      "MatchesRequest": "unknown"
    },
    "other_language": {
      "MatchesRequest": "refuted"
    },
    "language_not_given": {
      "MatchesRequest": "unknown"
    },
    "other_level": {
      "MatchesRequest": "refuted"
    },
    "level_not_given": {
      "MatchesRequest": "unknown"
    },
    "item_visitor_lacks": {
      "MatchesRequest": "refuted"
    },
    "item_not_answered": {
      "MatchesRequest": "unknown"
    },
    "items_not_given": {
      "MatchesRequest": "unknown"
    },
    "clashes_with_plans": {
      "MatchesRequest": "refuted"
    },
    "time_not_given": {
      "MatchesRequest": "unknown"
    }
  }
}
```

```json
{
  "individuals": {
    "open": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 1,
        "deadlinePassed": false
      }
    },
    "full": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 0,
        "deadlinePassed": false
      }
    },
    "late": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 5,
        "deadlinePassed": true
      }
    },
    "no_deadline_given": {
      "types": [
        "Event"
      ],
      "values": {
        "seatsLeft": 5
      }
    },
    "first_time": {
      "types": [
        "Application"
      ],
      "values": {
        "event": [
          "open"
        ],
        "duplicate": false
      },
      "closed": [
        "event"
      ]
    },
    "second_time": {
      "types": [
        "Application"
      ],
      "values": {
        "event": [
          "open"
        ],
        "duplicate": true
      },
      "closed": [
        "event"
      ]
    },
    "not_known_if_first": {
      "types": [
        "Application"
      ],
      "values": {
        "event": [
          "open"
        ]
      },
      "closed": [
        "event"
      ]
    },
    "to_full": {
      "types": [
        "Application"
      ],
      "values": {
        "event": [
          "full"
        ],
        "duplicate": false
      },
      "closed": [
        "event"
      ]
    },
    "to_late": {
      "types": [
        "Application"
      ],
      "values": {
        "event": [
          "late"
        ],
        "duplicate": false
      },
      "closed": [
        "event"
      ]
    },
    "to_no_deadline_given": {
      "types": [
        "Application"
      ],
      "values": {
        "event": [
          "no_deadline_given"
        ],
        "duplicate": false
      },
      "closed": [
        "event"
      ]
    }
  },
  "expected": {
    "first_time": {
      "AcceptedApplication": "entailed"
    },
    "second_time": {
      "AcceptedApplication": "refuted"
    },
    "not_known_if_first": {
      "AcceptedApplication": "unknown"
    },
    "to_full": {
      "AcceptedApplication": "refuted"
    },
    "to_late": {
      "AcceptedApplication": "refuted"
    },
    "to_no_deadline_given": {
      "AcceptedApplication": "unknown"
    }
  }
}
```

```json
{
  "individuals": {
    "some_left": {
      "types": [
        "Event"
      ],
      "values": {
        "full": false
      }
    },
    "none_left": {
      "types": [
        "Event"
      ],
      "values": {
        "full": true
      }
    },
    "not_said": {
      "types": [
        "Event"
      ],
      "values": {}
    }
  },
  "expected": {
    "some_left": {
      "NotFull": "entailed"
    },
    "none_left": {
      "NotFull": "refuted"
    },
    "not_said": {
      "NotFull": "unknown"
    }
  }
}
```

The three options are independent. A full session can still have a presenter place, and an invitation survives the regular deadline.

```json
{
  "individuals": {
    "full_talk": {
      "types": ["Event"],
      "values": {"seatsLeft": 0, "waitingEnabled": true, "deadlinePassed": false, "started": false, "presenterAvailable": true}
    },
    "reserved": {
      "types": ["Event"],
      "values": {"seatsLeft": 2, "waitingEnabled": true, "deadlinePassed": true, "started": false, "presenterAvailable": false}
    },
    "visitor": {
      "types": ["Application"],
      "values": {"event": ["full_talk"], "duplicate": false, "presenting": false, "invited": false},
      "closed": ["event"]
    },
    "named": {
      "types": ["Application"],
      "values": {"event": ["reserved"], "duplicate": false, "presenting": false, "invited": true},
      "closed": ["event"]
    },
    "signed_out": {
      "types": ["Application"],
      "values": {"event": ["full_talk"]},
      "closed": ["event"]
    }
  },
  "expected": {
    "visitor": {"AcceptedApplication": "refuted", "WaitlistApplication": "entailed", "PresenterApplication": "entailed"},
    "named": {"AcceptedApplication": "refuted", "WaitlistApplication": "refuted", "PresenterApplication": "entailed"},
    "signed_out": {"AcceptedApplication": "refuted", "WaitlistApplication": "unknown", "PresenterApplication": "unknown"}
  }
}
```
