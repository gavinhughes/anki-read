// What the copy of the app on this page has in it. The books are in the public domain and every passage is word for word. The notes are samples, written by hand.
// Words and density were worked out by engine/amount.mjs, and the prompts are the app's own, from engine/prompt.mjs.
const BOOKS = [
 {
  "id": "origin", "title": "On the Origin of Species", "author": "Charles Darwin", "year": "1859", "focus": "facts", "here": true, "out": [
   "Title Page",
   "Contents",
   "Index"
  ],
  "chapters": [
   { "n": 1, "t": "I. Variation under Domestication", "hl": { "yellow": 2
    },
    "notes": [
     { "q": "From which wild bird did Darwin believe every breed of domestic pigeon descends?", "a": "The rock pigeon", "c": "Darwin was convinced that every breed of domestic pigeon descends from the wild {{c1::rock pigeon}}.", "p": "all have descended from the rock-pigeon (Columba livia), including under this term several geographical races or sub-species, which differ from each other in the most trifling respects.", "h": "yellow", "alt": [
       "What is the wild ancestor of domestic pigeons?",
       "The rock pigeon"
      ]
     },
     { "q": "What is the Latin name of the rock pigeon?", "a": "<i>Columba livia</i>", "c": "The Latin name of the rock pigeon is {{c1::<i>Columba livia</i>}}.", "p": "all have descended from the rock-pigeon (Columba livia), including under this term several geographical races or sub-species", "latin": true, "alt": [
       "Which domestic bird did Darwin breed and study to show how far selection can change a species?",
       "The pigeon"
      ]
     },
     { "q": "Darwin noted that cats with blue eyes tend to share what other trait?", "a": "Deafness", "c": "Darwin noted that cats with {{c1::blue}} eyes tend to be {{c2::deaf}}.", "p": "thus cats with blue eyes are invariably deaf; colour and constitutional peculiarities go together", "h": "yellow", "x": "He used it as an example of traits that vary together.", "alt": [
       "What often comes with blue eyes in cats?",
       "Deafness"
      ]
     }
    ], "words": 11806, "density": 132
   },
   { "n": 3, "t": "III. Struggle for Existence", "hl": { "yellow": 3, "blue": 1
    },
    "notes": [
     { "q": "Which economist’s idea about population did Darwin extend to all animals and plants?", "a": "Thomas Malthus", "c": "Darwin’s struggle for existence extends the doctrine of {{c1::Malthus}} to all animals and plants.", "p": "It is the doctrine of Malthus applied with manifold force to the whole animal and vegetable kingdoms", "h": "blue", "alt": [
       "Whose theory of population shaped Darwin’s struggle for existence?",
       "Malthus"
      ]
     },
     { "q": "Which animal did Darwin choose as the slowest breeder, to show that even it could overrun the world?", "a": "The elephant", "c": "Darwin took the {{c1::elephant}} as the slowest breeder of all known animals.", "p": "The elephant is reckoned to be the slowest breeder of all known animals", "h": "yellow", "alt": [
       "In Darwin’s example, which animal breeds the slowest?",
       "The elephant"
      ]
     },
     { "q": "How could more cats in a district lead to more red clover, in Darwin’s example?", "a": "Cats eat the mice that destroy bees’ nests", "c": "In Darwin’s example, cats help red clover by eating the {{c1::mice}} that destroy {{c2::bees}}’ nests.", "p": "Now the number of mice is largely dependent, as every one knows, on the number of cats", "h": "yellow", "x": "Only bumblebees pollinate red clover.", "alt": [
       "In Darwin’s chain from cats to clover, what do the cats keep down?",
       "Mice"
      ]
     },
     { "q": "What did Darwin name the principle by which each slight variation, if useful, is preserved?", "a": "Natural selection", "c": "Darwin named the preservation of each slight, useful variation {{c1::natural selection}}.", "p": "I have called this principle, by which each slight variation, if useful, is preserved, by the term of Natural Selection, in order to mark its relation to man’s power of selection.", "h": "yellow", "alt": [
       "Why did Darwin use the word “selection” in natural selection?",
       "To echo selection by humans"
      ]
     }
    ], "words": 6241, "density": 114
   },
   { "n": 4, "t": "IV. Natural Selection", "hl": { "yellow": 4, "blue": 2
    },
    "notes": [
     { "q": "What did Darwin call the preservation of favourable variations and the rejection of injurious ones?", "a": "Natural selection", "c": "Darwin called the preservation of {{c1::favourable}} variations and the rejection of {{c2::injurious}} ones natural selection.", "p": "This preservation of favourable variations and the rejection of injurious variations, I call Natural Selection.", "h": "blue", "type": "Cloze", "x": "Variations that do neither are left alone.", "alt": [
       "What keeps useful variations and removes harmful ones?",
       "Natural selection"
      ]
     },
     { "q": "What is the Latin name of the common red clover?", "a": "<i>Trifolium pratense</i>", "c": "The Latin name of the common red clover is {{c1::<i>Trifolium pratense</i>}}.", "p": "The tubes of the corollas of the common red and incarnate clovers (Trifolium pratense and incarnatum) do not on a hasty glance appear to differ in length", "latin": true, "alt": [
       "Which bees did Darwin say are the only ones to visit red clover?",
       "Bumblebees"
      ]
     },
     { "q": "According to Darwin, how does natural selection affect variations that neither help nor harm?", "a": "It leaves them alone, so they go on varying", "c": "According to Darwin, variations that are neither useful nor injurious are {{c1::not affected}} by natural selection.", "p": "Variations neither useful nor injurious would not be affected by natural selection, and would be left a fluctuating element", "h": "yellow", "alt": [
       "How does natural selection act on neutral variations, in Darwin’s view?",
       "It doesn’t"
      ]
     },
     { "q": "Humans breed animals for their own good. For whose good does nature select, in Darwin’s contrast?", "a": "The good of the creature itself", "c": "In Darwin’s contrast, man selects for {{c1::his own}} good and nature for that of {{c2::the being itself}}.", "p": "Man selects only for his own good; Nature only for that of the being which she tends.", "h": "yellow", "alt": [
       "Darwin: man selects for his own good. Whom does nature select for?",
       "The creature"
      ]
     },
     { "q": "In Darwin’s sexual selection, what do males struggle over?", "a": "Mates", "c": "In {{c1::sexual selection}}, Darwin saw a struggle between males for {{c2::mates}}, not for survival.", "p": "This depends, not on a struggle for existence, but on a struggle between the males for possession of the females", "h": "blue", "x": "The loser doesn’t die, but leaves few or no offspring.", "alt": [
       "What does the loser suffer in sexual selection?",
       "Few or no offspring"
      ]
     },
     { "q": "Why do we never see natural selection happening, according to Darwin?", "a": "Its changes are too slow to notice", "c": "Darwin thought natural selection works too {{c1::slowly}} for us to see.", "p": "We see nothing of these slow changes in progress, until the hand of time has marked the long lapse of ages", "h": "yellow", "alt": [
       "Why is natural selection invisible to us, in Darwin’s view?",
       "It’s too slow"
      ]
     }
    ], "words": 15846, "density": 127
   },
   { "n": 7, "t": "VII. Instinct", "hl": {},
    "notes": [
     { "q": "Which insect’s building did Darwin rank among the most wonderful of all known instincts?", "a": "The hive bee’s comb", "c": "Darwin ranked the {{c1::hive bee}}’s comb-making among the most wonderful of all known instincts.", "p": "the slave-making instinct of certain ants; and the comb-making power of the hive-bee: these two latter instincts have generally, and most justly, been ranked by naturalists as the most wonderful of all known instincts.", "alt": [
       "What does the hive bee build by instinct?",
       "Its comb"
      ]
     },
     { "q": "Who discovered that some ants depend on slaves of another species?", "a": "Pierre Huber", "c": "The slave-making instinct of ants was discovered by {{c1::Pierre Huber}}.", "p": "This remarkable instinct was first discovered in the Formica (Polyerges) rufescens by Pierre Huber, a better observer even than his celebrated father.", "alt": [
       "Which naturalist discovered slave-making ants?",
       "Pierre Huber"
      ]
     },
     { "q": "Which bird’s habit of using other birds’ nests did Darwin explain as an inherited instinct?", "a": "The cuckoo", "c": "The {{c1::cuckoo}} lays her eggs in other birds’ nests, which Darwin explained as an inherited instinct.", "p": "the instinct which leads the cuckoo to lay her eggs in other birds’ nests", "alt": [
       "Which bird lays its eggs in other birds’ nests?",
       "The cuckoo"
      ]
     }
    ], "words": 12073, "density": 116
   }
  ]
 },
 {
  "id": "moby", "title": "Moby-Dick", "author": "Herman Melville", "year": "1851", "focus": "story", "here": true, "out": [
   "Title Page",
   "Etymology",
   "Extracts",
   "Epilogue"
  ],
  "chapters": [
   { "n": 1, "t": "1. Loomings", "hl": { "yellow": 1
    },
    "notes": [
     { "q": "In <i>Moby-Dick</i>, why does Ishmael go to sea whenever he feels gloomy?", "a": "It’s his cure for low spirits", "c": "In <i>Moby-Dick</i>, Ishmael goes to sea to drive off {{c1::low spirits}}.", "p": "It is a way I have of driving off the spleen and regulating the circulation.", "h": "yellow", "alt": [
       "What does Ishmael do when he’s gloomy, in <i>Moby-Dick</i>?",
       "He goes to sea"
      ]
     },
     { "q": "Which novel opens with “Call me Ishmael”?", "a": "<i>Moby-Dick</i>", "c": "<i>Moby-Dick</i> opens with the line “{{c1::Call me Ishmael}}.”", "p": "Call me Ishmael.", "alt": [
       "What is the first line of <i>Moby-Dick</i>?",
       "“Call me Ishmael.”"
      ]
     }
    ], "words": 2240, "density": 110
   },
   { "n": 32, "t": "32. Cetology", "hl": { "yellow": 2, "green": 1
    },
    "notes": [
     { "q": "In <i>Moby-Dick</i>, how does Ishmael define a whale?", "a": "A spouting fish with a horizontal tail", "c": "In <i>Moby-Dick</i>, Ishmael defines a whale as “a spouting {{c1::fish}} with a {{c2::horizontal}} tail.”", "p": "To be short, then, a whale is a spouting fish with a horizontal tail. There you have him.", "h": "yellow", "truth": "story", "alt": [
       "In <i>Moby-Dick</i>, what kind of animal does Ishmael say a whale is?",
       "A fish"
      ]
     },
     { "q": "Which naturalist separated whales from fish in his <i>System of Nature</i>?", "a": "Carl Linnaeus", "c": "In his <i>System of Nature</i>, {{c1::Carl Linnaeus}} separated whales from fish.", "p": "In his System of Nature, A.D. 1776, Linnæus declares, “I hereby separate the whales from the fish.”", "h": "green", "truth": "confirmed", "alt": [
       "Who first classified whales apart from fish?",
       "Linnaeus"
      ]
     },
     { "q": "What is the largest animal on Earth?", "a": "The sperm whale", "c": "The largest animal on Earth is the {{c1::sperm whale}}.", "p": "He is, without doubt, the largest inhabitant of the globe; the most formidable of all whales to encounter", "h": "yellow", "truth": "unsure", "alt": [
       "In <i>Moby-Dick</i>, which whale does Ishmael believe is the largest?",
       "The sperm whale"
      ]
     }
    ], "words": 5193, "density": 148
   },
   { "n": 36, "t": "36. The Quarter-Deck", "hl": { "yellow": 2, "blue": 1
    },
    "notes": [
     { "q": "In <i>Moby-Dick</i>, what does Ahab nail to the mast for the first man to sight the white whale?", "a": "A gold coin", "c": "In <i>Moby-Dick</i>, Ahab nails a {{c1::gold coin}} to the mast for whoever first sights the white whale.", "p": "look ye, whosoever of ye raises me that same white whale, he shall have this gold ounce, my boys!", "h": "blue", "alt": [
       "What reward does Ahab offer for sighting Moby Dick?",
       "A gold coin"
      ]
     },
     { "q": "In <i>Moby-Dick</i>, why does Ahab hunt the white whale?", "a": "It took his leg", "c": "In <i>Moby-Dick</i>, Ahab hunts the white whale because it took his {{c1::leg}}.", "p": "it was Moby Dick that dismasted me; Moby Dick that brought me to this dead stump I stand on now.", "h": "yellow", "alt": [
       "What did Moby Dick take from Ahab?",
       "His leg"
      ]
     },
     { "q": "In <i>Moby-Dick</i>, which mate calls Ahab’s revenge on a dumb animal madness?", "a": "Starbuck", "c": "In <i>Moby-Dick</i>, {{c1::Starbuck}} calls Ahab’s revenge on a dumb animal madness.", "p": "“Vengeance on a dumb brute!” cried Starbuck, “that simply smote thee from blindest instinct! Madness!", "h": "yellow", "alt": [
       "Who stands up to Ahab on the quarter-deck, in <i>Moby-Dick</i>?",
       "Starbuck"
      ]
     }
    ], "words": 2830, "density": 104
   }
  ]
 },
 {
  "id": "frankenstein", "title": "Frankenstein", "author": "Mary Shelley", "year": "1818", "focus": "story", "here": true, "out": [
   "Title Page",
   "Contents"
  ],
  "chapters": [
   { "n": 2, "t": "Chapter 2", "hl": {},
    "notes": [
     { "q": "In <i>Frankenstein</i>, which old writer first fires Victor’s passion for science?", "a": "Cornelius Agrippa", "c": "In <i>Frankenstein</i>, Victor’s passion for science begins with a book by {{c1::Cornelius Agrippa}}.", "p": "In this house I chanced to find a volume of the works of Cornelius Agrippa.", "alt": [
       "Whose book sets young Victor Frankenstein on his path?",
       "Cornelius Agrippa"
      ]
     },
     { "q": "In <i>Frankenstein</i>, what does young Victor see lightning destroy?", "a": "An old oak", "c": "In <i>Frankenstein</i>, lightning shatters an old {{c1::oak}} in front of young Victor.", "p": "so soon as the dazzling light vanished, the oak had disappeared, and nothing remained but a blasted stump.", "alt": [
       "What does lightning strike near Victor’s home, in <i>Frankenstein</i>?",
       "An oak"
      ]
     }
    ], "words": 2213, "density": 153
   },
   { "n": 4, "t": "Chapter 4", "hl": { "yellow": 1
    },
    "notes": [
     { "q": "In <i>Frankenstein</i>, why does Victor make his creature eight feet tall?", "a": "Small parts slowed him down", "c": "In <i>Frankenstein</i>, Victor makes his creature about {{c1::eight feet}} tall because small parts slowed him down.", "p": "As the minuteness of the parts formed a great hindrance to my speed, I resolved, contrary to my first intention, to make the being of a gigantic stature, that is to say, about eight feet in height", "h": "yellow", "alt": [
       "How tall is the creature in <i>Frankenstein</i>?",
       "About eight feet"
      ]
     },
     { "q": "In <i>Frankenstein</i>, what does Victor expect his new species to feel toward him?", "a": "Gratitude, as its creator", "c": "In <i>Frankenstein</i>, Victor imagines a new species that will {{c1::bless}} him as its creator.", "p": "A new species would bless me as its creator and source; many happy and excellent natures would owe their being to me.", "alt": [
       "What does Victor Frankenstein hope for from his creation?",
       "Gratitude"
      ]
     }
    ], "words": 2542, "density": 151
   },
   { "n": 5, "t": "Chapter 5", "hl": { "yellow": 2, "blue": 1
    },
    "notes": [
     { "q": "In <i>Frankenstein</i>, how does Victor feel the moment his creature comes to life?", "a": "Horror and disgust", "c": "In <i>Frankenstein</i>, Victor is filled with {{c1::horror}} the moment his creature comes to life.", "p": "now that I had finished, the beauty of the dream vanished, and breathless horror and disgust filled my heart.", "h": "blue", "alt": [
       "What does Victor feel when his creature wakes, in <i>Frankenstein</i>?",
       "Horror"
      ]
     },
     { "q": "In <i>Frankenstein</i>, how long does Victor work on his creature?", "a": "Nearly two years", "c": "In <i>Frankenstein</i>, Victor works on his creature for nearly {{c1::two years}}.", "p": "I had worked hard for nearly two years, for the sole purpose of infusing life into an inanimate body.", "h": "yellow", "alt": [
       "How long does it take Victor Frankenstein to make his creature?",
       "Two years"
      ]
     }
    ], "words": 2363, "density": 125
   },
   { "n": 10, "t": "Chapter 10", "hl": {},
    "notes": [
     { "q": "In <i>Frankenstein</i>, which two figures does the creature compare himself to?", "a": "Adam and the fallen angel", "c": "In <i>Frankenstein</i>, the creature says he should have been Victor’s {{c1::Adam}}, but is the {{c2::fallen angel}}.", "p": "I ought to be thy Adam, but I am rather the fallen angel, whom thou drivest from joy for no misdeed.", "alt": [
       "“I ought to be thy ___,” the creature tells Victor in <i>Frankenstein</i>.",
       "Adam"
      ]
     },
     { "q": "In <i>Frankenstein</i>, what does the creature say turned him into a fiend?", "a": "Misery", "c": "In <i>Frankenstein</i>, the creature says {{c1::misery}} made him a fiend.", "p": "I was benevolent and good; misery made me a fiend.", "alt": [
       "What made the creature cruel, by his own account in <i>Frankenstein</i>?",
       "Misery"
      ]
     }
    ], "words": 2364, "density": 118
   }
  ]
 },
 {
  "id": "beagle", "title": "The Voyage of the Beagle", "author": "Charles Darwin", "year": "1839", "focus": "facts", "read": 81, "out": [
   "Preface",
   "Index"
  ],
  "chapters": [
   { "n": 17, "t": "XVII. Galapagos Archipelago", "hl": { "yellow": 2, "blue": 1
    },
    "notes": [
     { "q": "Which feature of the Galápagos finches struck Darwin by its perfect gradation from species to species?", "a": "The size of the beak", "c": "Darwin was struck by the perfect gradation in the size of the {{c1::beaks}} of the Galápagos finches.", "p": "The most curious fact is the perfect gradation in the size of the beaks in the different species of Geospiza", "h": "blue", "alt": [
       "What varies step by step among the Galápagos finches?",
       "Beak size"
      ]
     },
     { "q": "What did the Galápagos vice-governor claim he could tell from a tortoise?", "a": "Which island it came from", "c": "The Galápagos vice-governor told Darwin he could tell which {{c1::island}} any tortoise came from.", "p": "declaring that the tortoises differed from the different islands, and that he could with certainty tell from which island any one was brought.", "h": "yellow", "alt": [
       "On the Galápagos, what does a tortoise’s shape reveal?",
       "Its island"
      ]
     },
     { "q": "Which land’s species do the plants and animals of the Galápagos most resemble?", "a": "America’s", "c": "The species of the Galápagos are found nowhere else, but resemble those of {{c1::America}}.", "p": "yet all show a marked relationship with those of America, though separated from that continent by an open space of ocean, between 500 and 600 miles in width.", "h": "yellow", "alt": [
       "Whose species do those of the Galápagos resemble?",
       "America’s"
      ]
     }
    ], "words": 11880, "density": 130
   }
  ]
 },
 {
  "id": "pride", "title": "Pride and Prejudice", "author": "Jane Austen", "year": "1813", "focus": "story", "read": 100, "out": [
   "Preface",
   "List of Illustrations"
  ],
  "chapters": [
   { "n": 1, "t": "Chapter 1", "hl": { "yellow": 1
    },
    "notes": [
     { "q": "In <i>Pride and Prejudice</i>, why is Mrs. Bennet excited about Mr. Bingley?", "a": "He’s rich, single, and could marry a daughter", "c": "In <i>Pride and Prejudice</i>, Mrs. Bennet is excited that Mr. {{c1::Bingley}} is rich and single.", "p": "A single man of large fortune; four or five thousand a year. What a fine thing for our girls!", "h": "yellow", "alt": [
       "What does Mrs. Bennet want from Mr. Bingley, in <i>Pride and Prejudice</i>?",
       "That he marry a daughter"
      ]
     },
     { "q": "How does the first line of <i>Pride and Prejudice</i> say a rich single man must feel?", "a": "In want of a wife", "c": "In <i>Pride and Prejudice</i>, a single man with a good fortune “must be in want of {{c1::a wife}}.”", "p": "a single man in possession of a good fortune must be in want of a wife.", "alt": [
       "What must a rich single man want, in the first line of <i>Pride and Prejudice</i>?",
       "A wife"
      ]
     }
    ], "words": 892, "density": 90
   },
   { "n": 34, "t": "Chapter 34", "hl": { "blue": 1, "yellow": 1
    },
    "notes": [
     { "q": "In <i>Pride and Prejudice</i>, how does Elizabeth answer Darcy’s first proposal?", "a": "She refuses him", "c": "In <i>Pride and Prejudice</i>, Elizabeth {{c1::refuses}} Darcy’s first proposal.", "p": "I had not known you a month before I felt that you were the last man in the world whom I could ever be prevailed on to marry.", "h": "blue", "alt": [
       "How does Darcy’s first proposal end, in <i>Pride and Prejudice</i>?",
       "Elizabeth refuses"
      ]
     },
     { "q": "In <i>Pride and Prejudice</i>, whose happiness does Elizabeth accuse Darcy of ruining?", "a": "Her sister Jane’s", "c": "In <i>Pride and Prejudice</i>, Elizabeth accuses Darcy of ruining the happiness of her sister {{c1::Jane}}.", "p": "do you think that any consideration would tempt me to accept the man who has been the means of ruining, perhaps for ever, the happiness of a most beloved sister?", "h": "yellow", "alt": [
       "Which sister does Elizabeth defend when she refuses Darcy?",
       "Jane"
      ]
     }
    ], "words": 2111, "density": 131
   }
  ]
 },
 {
  "id": "alice", "title": "Alice’s Adventures in Wonderland", "author": "Lewis Carroll", "year": "1865", "focus": "story", "read": 64, "out": [
   "Title Page",
   "Contents"
  ],
  "chapters": [
   { "n": 1, "t": "I. Down the Rabbit-Hole", "hl": { "yellow": 1
    },
    "notes": [
     { "q": "In <i>Alice’s Adventures in Wonderland</i>, what about the White Rabbit makes Alice follow him?", "a": "He takes a watch from his waistcoat pocket", "c": "Alice follows the White Rabbit after he takes a {{c1::watch}} from his waistcoat pocket.", "p": "it flashed across her mind that she had never before seen a rabbit with either a waistcoat-pocket, or a watch to take out of it", "h": "yellow", "alt": [
       "What does the White Rabbit take from his pocket?",
       "A watch"
      ]
     },
     { "q": "In <i>Alice’s Adventures in Wonderland</i>, what does Alice check for before drinking from the bottle?", "a": "Whether it’s marked “poison”", "c": "Before she drinks, Alice checks whether the bottle is marked “{{c1::poison}}.”", "p": "“No, I’ll look first,” she said, “and see whether it’s marked ‘poison’ or not”", "alt": [
       "What do the words on Alice’s bottle say?",
       "“Drink me”"
      ]
     }
    ], "words": 2168, "density": 51
   },
   { "n": 7, "t": "VII. A Mad Tea-Party", "hl": {},
    "notes": [
     { "q": "In <i>Alice’s Adventures in Wonderland</i>, why is it always teatime for the Hatter?", "a": "Time stopped at six after a quarrel", "c": "For the Hatter it’s always {{c1::six o’clock}}, so it’s always teatime.", "p": "“he won’t do a thing I ask! It’s always six o’clock now.”", "alt": [
       "What time is it always for the Mad Hatter?",
       "Six o’clock"
      ]
     },
     { "q": "What riddle does the Hatter ask Alice, to which he has no answer?", "a": "Why is a raven like a writing desk?", "c": "The Hatter’s riddle asks why a {{c1::raven}} is like a {{c2::writing desk}}.", "p": "“Why is a raven like a writing-desk?”", "alt": [
       "In the Hatter’s riddle, what is like a writing desk?",
       "A raven"
      ]
     }
    ], "words": 2317, "density": 60
   }
  ]
 },
 {
  "id": "walden", "title": "Walden", "author": "Henry David Thoreau", "year": "1854", "focus": "facts", "read": 23, "out": [
   "Contents"
  ],
  "chapters": [
   { "n": 2, "t": "Where I Lived, and What I Lived For", "hl": { "blue": 1, "yellow": 1
    },
    "notes": [
     { "q": "Why did Thoreau go to live in the woods at Walden?", "a": "To live deliberately, facing only the essentials", "c": "Thoreau went to the woods because he wished to live {{c1::deliberately}}.", "p": "I went to the woods because I wished to live deliberately, to front only the essential facts of life", "h": "blue", "alt": [
       "How did Thoreau wish to live at Walden?",
       "Deliberately"
      ]
     },
     { "q": "On which holiday in 1845 did Thoreau move into his house at Walden?", "a": "The Fourth of July", "c": "Thoreau moved into his house at Walden on {{c1::July 4}}, {{c2::1845}}.", "p": "which, by accident, was on Independence Day, or the Fourth of July, 1845", "h": "yellow", "alt": [
       "In what year did Thoreau move to Walden Pond?",
       "1845"
      ]
     },
     { "q": "Which word does Thoreau repeat three times as his cure for a life frittered away by detail?", "a": "Simplicity", "c": "Thoreau’s cure for a life frittered away by detail is “{{c1::Simplicity}}, simplicity, simplicity!”", "p": "Our life is frittered away by detail.", "alt": [
       "What did Thoreau urge instead of a life full of detail?",
       "Simplicity"
      ]
     }
    ], "words": 6150, "density": 104
   }
  ]
 }
]
// What a plan for each whole book has: for each chapter, by its number, why it deserves many notes or few, and how much each of its notes matters to the book, from 1 (most) to 5.
// across has notes on what no single chapter says.
const PLANS = {
  origin: {
    1: { why: 'Starts from what breeders do, the model for all that follows', levels: [2, 5, 4] },
    3: { why: 'Explains why living things must compete, and names the principle', levels: [2, 4, 3, 1] },
    4: { why: 'Sets out the argument the rest of the book rests on', levels: [1, 5, 3, 2, 2, 3] },
    7: { why: 'Tests the argument on instincts, mostly with examples', levels: [3, 4, 3] },
    across: [{ q: 'In Darwin’s argument, what does in nature what breeders do with pigeons?', a: 'The struggle for existence', c: 'In Darwin’s argument, the {{c1::struggle for existence}} does in nature what breeders do with pigeons.', alt: ['What is nature’s counterpart to a pigeon breeder, for Darwin?', 'The struggle for existence'] }],
  },
  moby: {
    1: { why: 'Introduces Ishmael, and why he goes to sea', levels: [2, 1] },
    32: { why: 'Mostly a catalogue of whales, which stops the story', levels: [3, 5, 5] },
    36: { why: 'Ahab says what the voyage is really for', levels: [3, 1, 2] },
    across: [{ q: 'In <i>Moby-Dick</i>, Ishmael goes to sea to lift his spirits. What does the voyage turn out to be for?', a: 'Ahab’s revenge on the white whale', c: 'In <i>Moby-Dick</i>, Ishmael goes to sea to lift his spirits, but the voyage turns out to be for {{c1::Ahab’s revenge}}.', alt: ['In <i>Moby-Dick</i>, what is the voyage really for?', 'Ahab’s revenge'] }],
  },
  frankenstein: {
    2: { why: 'Where Victor’s passion for science begins', levels: [3, 4] },
    4: { why: 'Victor builds the creature, and says what he hopes for', levels: [4, 2] },
    5: { why: 'The creature wakes, and Victor’s dream ends', levels: [1, 3] },
    10: { why: 'The creature tells Victor what made him cruel', levels: [2, 1] },
    across: [{ q: 'In <i>Frankenstein</i>, Victor expects gratitude from his creature. What does he get?', a: 'An enemy', c: 'In <i>Frankenstein</i>, Victor expects gratitude from his creature, but makes {{c1::an enemy}} of it.', alt: ['In <i>Frankenstein</i>, what does the creature become to Victor?', 'His enemy'] }],
  },
  beagle: { 17: { why: 'The islands that made Darwin wonder how species arise', levels: [1, 2, 2] } },
  pride: { 1: { why: 'Sets up the story: a rich bachelor, and five daughters to marry', levels: [2, 1] }, 34: { why: 'The first proposal, where the story turns', levels: [1, 2] } },
  alice: { 1: { why: 'How Alice gets into Wonderland', levels: [1, 3] }, 7: { why: 'One joke after another about time and words', levels: [2, 4] } },
  walden: { 2: { why: 'Says outright why Thoreau went to the woods', levels: [1, 3, 2] } },
}
const PROMPTS = {
 "facts": "Write notes that will still be worth reviewing years from now.\n\nWhat to ask about\n- Choose what matters most: the main ideas, causes and turning points, and the people, places, dates and terms needed to understand them. Skip trivia and passing details.\n- Ask why and how, not only who, what and when.\n\nOne thing at a time\n- Each note tests one fact or idea. If an answer has two parts, write two notes.\n- Never ask for a list. If the items matter, ask about each one by itself.\n\nQuestions\n- Keep them short and exact, with only one right answer. If something else could also be right, add just enough to rule it out.\n- Don't give the answer away, or let it be guessed from the wording.\n- Never ask yes-or-no or either-or questions.\n- Use fresh words instead of copying the book's sentences, so the idea is remembered and not the phrasing. Quote only when the exact words matter.\n\nAnswers\n- Make them as short as possible: a word, a name, a number or one brief phrase, usually under ten words.\n- Background goes in an extra field, if the card type has one, and never in the answer. Keep it to one short sentence, and leave it empty if it adds nothing.\n\nCloze notes\n- Use them for names, dates, numbers and terms, in one short sentence.\n- Hide only a word or short phrase that's worth recalling, and leave enough to work out what's missing.\n\nContext\n- Every note must make sense by itself, with no book open. Name the people, places and dates, and never write \"the chapter\", \"the author\" or \"this\".\n- Ask about general knowledge in general terms, without naming the book. Name the book only for its story or its author's own opinion, and never present something invented as real.\n\nAccuracy\n- State only what the chapter supports. Give units, and BCE or CE where it could be unclear. Give the year for anything that changes over time.\n- When two things are easy to mix up, word the notes so the difference is clear.\n- For a single highlighted word, define it in general and use its sentence from the book as the example.\n\nFollow the reader's own notes for card types, fields and formatting. Follow these instructions for what to ask and how long to make it.",
 "story": "Help the reader remember the gist of the story, not its details.\n\nWhat to ask about\n- Choose the events that change the story, why they happen, and what they lead to.\n- Introduce a character, place or invented idea only if the story depends on it.\n- Include a striking moment or line if it's what a reader would want to remember.\n- Skip descriptions, minor characters, and steps along the way.\n- Make a note of real science or history only if it's worth knowing outside the book. Word it as general knowledge, without naming the book.\n- Name the book in every note about the story.\n\nOne thing at a time\n- Each note tests one fact or idea. If an answer has two parts, write two notes.\n- Never ask for a list. If the items matter, ask about each one by itself.\n\nQuestions\n- Keep them short and exact, with only one right answer. If something else could also be right, add just enough to rule it out.\n- Don't give the answer away, or let it be guessed from the wording.\n- Never ask yes-or-no or either-or questions.\n- Use fresh words instead of copying the book's sentences, so the idea is remembered and not the phrasing. Quote only when the exact words matter.\n\nAnswers\n- Make them as short as possible: a word, a name, a number or one brief phrase, usually under ten words.\n- Background goes in an extra field, if the card type has one, and never in the answer. Keep it to one short sentence, and leave it empty if it adds nothing.\n\nCloze notes\n- Use them for names, dates, numbers and terms, in one short sentence.\n- Hide only a word or short phrase that's worth recalling, and leave enough to work out what's missing.\n\nContext\n- Every note must make sense by itself, with no book open. Name the people, places and dates, and never write \"the chapter\", \"the author\" or \"this\".\n- Never present something invented as real.\n\nAccuracy\n- State only what the chapter supports. Give units, and BCE or CE where it could be unclear. Give the year for anything that changes over time.\n- When two things are easy to mix up, word the notes so the difference is clear.\n- For a single highlighted word, define it in general and use its sentence from the book as the example.\n\nFollow the reader's own notes for card types, fields and formatting. Follow these instructions for what to ask and how long to make it."
}
