// The example gallery: ready-made drawings for a child to run and change. Each example has a
// title and a program in every UI language, written with that language's command and colour
// names and comments; both versions draw the same (test/examples.test.js checks this).
// These are Logo programs, not command lookups: a renamed command breaks that test.

export const examples = [
  {
    id: 'square',
    title: { hu: 'Négyzet', en: 'Square' },
    code: {
      hu: `; Négyzet: négy oldal, és minden sarokban egy derékszög
ismételd 4 [előre 100 jobbra 90]
; Próbáld ki: írd át a 4-et 6-ra, a 90-et 60-ra!
`,
      en: `; A square: four sides, and a right angle at every corner
repeat 4 [forward 100 right 90]
; Try it: change 4 to 6 and 90 to 60!
`,
    },
  },
  {
    id: 'star',
    title: { hu: 'Csillag', en: 'Star' },
    code: {
      hu: `; Ötágú csillag: minden csúcsnál 144 fokot fordul a teknőc
tollatfel hátra 75 tollatle
tollszín "narancs
tollvastagság 3
ismételd 5 [előre 150 jobbra 144]
`,
      en: `; A five-pointed star: the turtle turns 144 degrees at every point
penup back 75 pendown
setpencolor "orange
setpensize 3
repeat 5 [forward 150 right 144]
`,
    },
  },
  {
    id: 'spiral',
    title: { hu: 'Spirál', en: 'Spiral' },
    code: {
      hu: `; Spirál: minden oldal egy kicsit hosszabb az előzőnél
tollszín "kék
legyen "oldal 2
ismételd 56 [előre :oldal jobbra 91 legyen "oldal :oldal + 3]
; Próbáld ki: fordulj 91 helyett 121 fokot!
`,
      en: `; A spiral: every side is a little longer than the one before
setpencolor "blue
make "side 2
repeat 56 [forward :side right 91 make "side :side + 3]
; Try it: turn 121 degrees instead of 91!
`,
    },
  },
  {
    id: 'flower',
    title: { hu: 'Virág', en: 'Flower' },
    code: {
      hu: `; Virág: tizenkét szirom a közepe körül, zöld száron
tanuld ív
  ismételd 30 [előre 2.5 jobbra 3]
vége
tanuld szirom
  ismételd 2 [ív jobbra 90]
vége
; a szár, alulról felfelé
tollatfel hátra 110 tollatle
tollszín "zöld
tollvastagság 3
előre 150
; a szirmok
tollszín "rózsaszín
tollvastagság 2
ismételd 12 [szirom jobbra 30]
`,
      en: `; A flower: twelve petals around the middle, on a green stem
to arc
  repeat 30 [forward 2.5 right 3]
end
to petal
  repeat 2 [arc right 90]
end
; the stem, from the bottom up
penup back 110 pendown
setpencolor "green
setpensize 3
forward 150
; the petals
setpencolor "pink
setpensize 2
repeat 12 [petal right 30]
`,
    },
  },
  {
    id: 'tree',
    title: { hu: 'Fraktálfa', en: 'Fractal tree' },
    code: {
      hu: `; Fraktálfa: minden ágon két kisebb fa nő
tanuld fa :méret
  ha :méret < 5 [állj]
  előre :méret
  balra 30 fa :méret * 0.7
  jobbra 60 fa :méret * 0.7
  balra 30 hátra :méret
vége
tollatfel hátra 100 tollatle
tollszín "barna
fa 65
`,
      en: `; A fractal tree: every branch carries two smaller trees
to tree :size
  if :size < 5 [stop]
  forward :size
  left 30 tree :size * 0.7
  right 60 tree :size * 0.7
  left 30 back :size
end
penup back 100 pendown
setpencolor "brown
tree 65
`,
    },
  },
  {
    id: 'snowflake',
    title: { hu: 'Hópehely', en: 'Snowflake' },
    code: {
      hu: `; Koch-hópehely: minden oldal négy kisebb oldalból áll
tanuld oldal :hossz :mélység
  hakülönben :mélység = 0 [előre :hossz] [
    oldal :hossz / 3 :mélység - 1
    balra 60
    oldal :hossz / 3 :mélység - 1
    jobbra 120
    oldal :hossz / 3 :mélység - 1
    balra 60
    oldal :hossz / 3 :mélység - 1
  ]
vége
tollatfel hátra 90 balra 90 előre 52 jobbra 90 tollatle
tollszín "türkiz
ismételd 3 [oldal 180 3 jobbra 120]
; Próbáld ki: 3 helyett 0, 1 vagy 2 mélységgel!
`,
      en: `; A Koch snowflake: every side is made of four smaller sides
to side :length :depth
  ifelse :depth = 0 [forward :length] [
    side :length / 3 :depth - 1
    left 60
    side :length / 3 :depth - 1
    right 120
    side :length / 3 :depth - 1
    left 60
    side :length / 3 :depth - 1
  ]
end
penup back 90 left 90 forward 52 right 90 pendown
setpencolor "turquoise
repeat 3 [side 180 3 right 120]
; Try it: a depth of 0, 1 or 2 instead of 3!
`,
    },
  },
];
