// Every string the page shows, keyed, in each UI language. index.html marks where each one
// goes (data-i18n="key" for the text, data-i18n-<attribute>="key" for an attribute) and
// app.js fills them in. A string is text, or a function of params for text with values in it.
// The error messages are here too (errorMessages), one per LogoError code.

import { colors } from './colors.js';

export const languages = ['hu', 'en'];
export const defaultLanguage = 'hu';

export const strings = {
  hu: {
    title: 'vibed-logo – Logo gyerekeknek',
    languageSwitch: 'Nyelv',
    languageCode: 'HU',
    languageName: 'Magyar',
    run: 'Futtasd!',
    runShortcut: 'Ctrl+Enter',
    runHint: 'Futtatás: Ctrl+Enter',
    editorLabel: 'Program',
    outputLabel: 'Kiírás',
    canvasLabel: 'Rajzlap',
    statusStart: 'Írj egy programot, és nyomd meg a Futtasd! gombot.',
    statusDone: 'Kész!',
    statusDrawing: 'Rajzol a teknős…',
    statusError: ({ line, message }) => `${line}. sor: ${message}`,
    statusErrorHint: 'Kattints ide, és kijelölöm a hibás sort.',
    open: 'Megnyitás',
    openHint: 'Program betöltése egy .logo vagy .txt fájlból',
    save: 'Mentés',
    saveHint: 'A program letöltése .logo fájlként',
    defaultFileName: 'programom',
    openFailed: ({ name }) => `Ezt a fájlt nem tudom megnyitni: ${name}. Válassz egy .logo vagy .txt fájlt.`,
    share: 'Megosztás',
    shareHint: 'Link másolása, amely ezt a programot nyitja meg',
    shareCopied: 'A link a vágólapra került. Bárhová beillesztheted.',
    shareNotCopied: 'Nem tudtam a vágólapra tenni a linket. Másold ki a címsorból.',
    shareEmpty: 'Nincs mit megosztani: a program üres. Írj be valamit, és próbáld újra.',
    shareTooLong: 'Ez a program túl hosszú egy linkhez. Mentsd el fájlba a Mentés gombbal, és azt oszd meg.',
    png: 'PNG',
    pngHint: 'A rajz letöltése PNG képként',
    svg: 'SVG',
    svgHint: 'A rajz letöltése SVG vektoros képként',
    reference: 'Parancsok',
    referenceHint: 'Az összes parancs, példákkal',
    referenceClose: 'Bezárás',
    referenceOtherNames: 'Angolul:',
    referenceInputs: ({ count }) => (count === 1 ? 'Bemenete:' : 'Bemenetei:'),
    tryIt: 'Próbáld ki!',
    tryItHint: 'A példát beteszi a program helyére, és lefuttatja',
    backToProgram: 'Vissza a programomhoz',
    backToProgramHint: 'Visszateszi a programot, amely a példák előtt volt',
    gallery: 'Példák',
    galleryHint: 'Kész rajzok, amelyeket lefuttathatsz és átírhatsz',
    groupMovement: 'Mozgás',
    groupPen: 'Toll',
    groupControl: 'Vezérlés',
    groupVariables: 'Változók',
    groupProcedures: 'Eljárások',
    groupOther: 'Egyéb',
    speed: 'Sebesség',
    speedSlow: 'Lassan',
    speedSlowHint: 'A teknős lépésről lépésre rajzol',
    speedFast: 'Gyorsan',
    speedFastHint: 'A teknős gyorsan rajzol, hogy lásd, merre jár',
    speedInstant: 'Azonnal',
    speedInstantHint: 'A rajz egyből kész',
  },
  en: {
    title: 'vibed-logo – Logo for children',
    languageSwitch: 'Language',
    languageCode: 'EN',
    languageName: 'English',
    run: 'Run!',
    runShortcut: 'Ctrl+Enter',
    runHint: 'Run: Ctrl+Enter',
    editorLabel: 'Program',
    outputLabel: 'Output',
    canvasLabel: 'Drawing',
    statusStart: 'Write a program and press Run!',
    statusDone: 'Done!',
    statusDrawing: 'The turtle is drawing…',
    statusError: ({ line, message }) => `Line ${line}: ${message}`,
    statusErrorHint: 'Click here to select the line with the mistake.',
    open: 'Open',
    openHint: 'Load a program from a .logo or .txt file',
    save: 'Save',
    saveHint: 'Download the program as a .logo file',
    defaultFileName: 'my-program',
    openFailed: ({ name }) => `I can't open ${name}. Choose a .logo or .txt file.`,
    share: 'Share',
    shareHint: 'Copy a link that opens this program',
    shareCopied: 'Link copied. Paste it anywhere you like.',
    shareNotCopied: "I couldn't copy the link. Copy it from the address bar.",
    shareEmpty: 'There is nothing to share: the program is empty. Type something and try again.',
    shareTooLong: 'This program is too long for a link. Save it to a file with Save and share that.',
    png: 'PNG',
    pngHint: 'Download the drawing as a PNG picture',
    svg: 'SVG',
    svgHint: 'Download the drawing as an SVG vector picture',
    reference: 'Commands',
    referenceHint: 'Every command, with examples',
    referenceClose: 'Close',
    referenceOtherNames: 'In Hungarian:',
    referenceInputs: ({ count }) => (count === 1 ? 'Input:' : 'Inputs:'),
    tryIt: 'Try it!',
    tryItHint: 'Put the example in place of the program and run it',
    backToProgram: 'Back to my program',
    backToProgramHint: 'Put back the program you had before the examples',
    gallery: 'Examples',
    galleryHint: 'Ready-made drawings to run and change',
    groupMovement: 'Movement',
    groupPen: 'Pen',
    groupControl: 'Control',
    groupVariables: 'Variables',
    groupProcedures: 'Procedures',
    groupOther: 'Other',
    speed: 'Speed',
    speedSlow: 'Slow',
    speedSlowHint: 'The turtle draws step by step',
    speedFast: 'Fast',
    speedFastHint: 'The turtle draws quickly, so you can see where it goes',
    speedInstant: 'Instant',
    speedInstantHint: 'The drawing is ready at once',
  },
};

// The string for key in lang, with params filled in.
export function translate(lang, key, params = {}) {
  const value = strings[lang][key];
  return typeof value === 'function' ? value(params) : value;
}

// The colour names in a language, for messages that list them.
const colorNames = (lang) => colors.map((color) => color.names[lang]).join(', ');

// A value as a message shows it: an empty word (from a lone ") is named, not left blank.
const shown = (value, empty) => (value === '' ? empty : value);
const hu = (value) => shown(value, 'üres szó');
const en = (value) => shown(value, 'an empty word');

// One message per LogoError code and language, a function of the error's params. Names and
// values are echoed as the child wrote them. The Hungarian messages put a name after a colon
// ("Ehhez több bemenet kell: fd."), so no article (a / az) has to agree with it.
export const errorMessages = {
  hu: {
    unexpectedCharacter: ({ char }) => `Ezt a jelet itt nem értem: ${char}`,
    noCommand: ({ value }) => `Ezt adtad meg: ${hu(value)}, de nem mondtad meg, mit csináljak vele.`,
    notAReporter: ({ name, caller }) => `Ez nem ad vissza értéket, ezért nem lehet bemenet: ${name}. Ennek adtad: ${caller}.`,
    notEnoughInputs: ({ name }) => `Ehhez több bemenet kell: ${name}.`,
    unknownCommand: ({ name, suggestion }) => `Nem tudom, mit jelent: ${name}.${suggestion ? ` Erre gondoltál: ${suggestion}?` : ''}`,
    wrongInputType: ({ name, value }) => `Ezzel a bemenettel nem tud mit kezdeni: ${name}. Ezt kapta: ${hu(value)}.`,
    notABoolean: ({ name, value }) => `Ehhez true vagy false kell, mint az 1 < 2 válasza: ${name}. Ezt kapta: ${hu(value)}.`,
    notAList: ({ name, value }) => `Ehhez [ ] közé írt utasítások kellenek: ${name}. Ezt kapta: ${hu(value)}.`,
    unmatchedBracket: ({ bracket }) => ({
      '[': 'Ezt a [ jelet sehol sem zárja be egy ].',
      ']': 'Ennek a ] jelnek nincs párja: nincs előtte [.',
      '(': 'Ezt a ( jelet sehol sem zárja be egy ).',
      ')': 'Ennek a ) jelnek nincs párja: nincs előtte (.',
    })[bracket],
    tooDeeplyNested: ({ limit, bracket, name }) => {
      if (name !== undefined) return `Legfeljebb ${limit} ilyen bemenet lehet egymásban: ${name}.`;
      return bracket === '(' ? `A zárójelek és a listák legfeljebb ${limit} mélyen lehetnek egymásban.`
        : `A listák legfeljebb ${limit} mélyen lehetnek egymásban.`;
    },
    emptyParentheses: () => 'Ebben a ( ) párban nincs semmi.',
    tooMuchInParentheses: () => 'Ebben a ( ) párban egynél több érték van.',
    unsetVariable: ({ name }) => `Ennek a változónak még nincs értéke: :${name}.`,
    badVariableName: ({ value }) => (value === ''
      ? 'A változónak név kell.'
      : `Ez nem lehet egy változó neve: ${value}, mert :${value} nem olvasná vissza. Hagyd ki a szóközt és ezeket: [ ] ( ) ; + - * / = < >.`),
    divideByZero: () => 'Nullával nem tudok osztani.',
    numberTooBig: () => 'Ez a szám túl nagy nekem.',
    notInsideRepeat: ({ name }) => `Ez csak ismétlésen belül működik: ${name}.`,
    primitiveRedefined: ({ name }) => `Ez már egy parancs neve, ezért eljárás nem kaphatja meg: ${name}. Válassz másik nevet.`,
    procedureDefinedTwice: ({ name }) => `Már van ilyen nevű eljárás: ${name}. Válassz másik nevet.`,
    missingEnd: ({ name, end }) => `Ez az eljárás nem ér véget: ${name}. Az utolsó utasítása után írd ezt: ${end}.`,
    endWithoutTo: ({ name }) => `Ez nem zár le egy eljárást sem: ${name}.`,
    misplacedTo: ({ name }) => `Ezzel csak külön kezdhetsz eljárást, nem [ ] vagy ( ) között, és nem egy másik eljárásban: ${name}.`,
    notInsideProcedure: ({ name }) => `Ez csak eljáráson belül működik: ${name}.`,
    tooLong: () => 'A program túl sokáig futott, ezért leállítottam.',
    tooDeep: () => 'Túl sok eljárás és ismétlés fut egymásban, ezért leállítottam. Lehet, hogy egy eljárás a végtelenségig hívja önmagát?',
    unknownColor: ({ value }) => `${value === '' ? 'Az üres szó nem szín' : `Nem ismerem ezt a színt: ${value}`}. Válassz ezek közül: ${colorNames('hu')}.`,
    turtleTooFar: ({ name }) => `Ettől túl messzire menne a teknőc: ${name}.`,
  },
  en: {
    unexpectedCharacter: ({ char }) => `I don't understand the character ${char} here.`,
    noCommand: ({ value }) => `You gave me ${en(value)}, but you didn't say what to do with it.`,
    notAReporter: ({ name, caller }) => `${name} doesn't give back a value, so ${caller} can't use it as an input.`,
    notEnoughInputs: ({ name }) => `${name} needs more inputs.`,
    unknownCommand: ({ name, suggestion }) => `I don't know how to ${name}.${suggestion ? ` Did you mean ${suggestion}?` : ''}`,
    wrongInputType: ({ name, value }) => `${name} doesn't like ${en(value)} as an input.`,
    notABoolean: ({ name, value }) => `${name} needs true or false here, like the answer to 1 < 2, not ${en(value)}.`,
    notAList: ({ name, value }) => `${name} needs a list of instructions in [ ] here, not ${en(value)}.`,
    unmatchedBracket: ({ bracket }) => ({
      '[': 'This [ is never closed with a ].',
      ']': 'This ] has no [ before it.',
      '(': 'This ( is never closed with a ).',
      ')': 'This ) has no ( before it.',
    })[bracket],
    tooDeeplyNested: ({ limit, bracket, name }) => {
      if (name !== undefined) return `Inputs like ${name} inside other inputs can only be nested ${limit} deep.`;
      return bracket === '(' ? `Parentheses and lists can only be nested ${limit} deep.` : `Lists can only be nested ${limit} deep.`;
    },
    emptyParentheses: () => 'There is nothing inside these ( ).',
    tooMuchInParentheses: () => 'There is more than one value inside these ( ).',
    unsetVariable: ({ name }) => `:${name} has no value yet.`,
    badVariableName: ({ value }) => (value === ''
      ? 'A variable needs a name.'
      : `${value} can't be the name of a variable: :${value} would not read it. Leave out spaces, [ ] ( ) ; and + - * / = < >.`),
    divideByZero: () => "I can't divide by zero.",
    numberTooBig: () => 'That number is too big for me.',
    notInsideRepeat: ({ name }) => `${name} only works inside a loop.`,
    primitiveRedefined: ({ name }) => `${name} is already a command, so a procedure can't have that name. Choose another one.`,
    procedureDefinedTwice: ({ name }) => `There is already a procedure called ${name}. Choose another name.`,
    missingEnd: ({ name, end }) => `The procedure ${name} has no ${end}: write ${end} after its last instruction.`,
    endWithoutTo: ({ name }) => `This ${name} doesn't end any procedure.`,
    misplacedTo: ({ name }) => `${name} can only start a procedure on its own, not inside [ ], ( ) or another procedure.`,
    notInsideProcedure: ({ name }) => `${name} only works inside a procedure.`,
    tooLong: () => 'The program took too long, so I stopped it.',
    tooDeep: () => 'Too many procedures and loops are running inside each other, so I stopped. Does a procedure call itself forever?',
    unknownColor: ({ value }) => `${value === '' ? 'An empty word is not a colour' : `I don't know the colour ${value}`}. Try one of these: ${colorNames('en')}.`,
    turtleTooFar: ({ name }) => `${name} would take the turtle too far away.`,
  },
};

// The message for a LogoError code in lang (English by default), with its params filled in.
export function formatMessage(code, params = {}, lang = 'en') {
  const format = errorMessages[lang]?.[code] ?? errorMessages.en[code];
  return format ? format(params) : code;
}
