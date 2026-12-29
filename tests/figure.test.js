import { expect, test } from 'bun:test';
import { POSES, poseFor } from '../js/figure.js';

test('Übliche Übungsnamen bekommen die passende Figur', () => {
  const expected = {
    kniebeuge: ['Kniebeuge', 'Kniebeugen Langhantel', 'Front Squat', 'Hackenschmidt'],
    kreuzheben: ['Kreuzheben', 'Deadlift'],
    rumaenisch: ['Rumänisches Kreuzheben', 'RDL', 'Kreuzheben gestreckt'],
    rudernVor: ['Langhantelrudern vorgebeugt', 'Kurzhantelrudern', 'T-Bar Rudern'],
    rudernKabel: ['Rudern am Kabel', 'Kabelrudern sitzend', 'Seated Row'],
    rudernMaschine: ['Rudern Maschine'],
    bank: ['Bankdrücken', 'Bankdrücken Maschine oder Langhantel', 'Bankdrücken Kurzhantel', 'Brustpresse', 'Bench Press'],
    schraegbank: ['Schrägbankdrücken', 'Incline Bench Press'],
    liegestuetz: ['Liegestütze', 'Push-ups'],
    plank: ['Plank', 'Unterarmstütz'],
    crunch: ['Crunches', 'Sit-ups', 'Russian Twist'],
    crunchKabel: ['Crunches Maschine oder Kabel', 'Bauchmaschine', 'Kabel-Crunches'],
    beinheben: ['Beinheben hängend', 'Knieheben'],
    beinpresse: ['Beinpresse'],
    beinstrecker: ['Beinstrecker', 'Leg Extension'],
    beinbeuger: ['Beinbeuger', 'Beincurls', 'Leg Curl'],
    ausfall: ['Ausfallschritte', 'Bulgarian Split Squats'],
    huefte: ['Hip Thrust', 'Beckenheben'],
    waden: ['Wadenheben stehend'],
    trizeps: ['Trizepsdrücken', 'Trizeps am Kabel', 'Pushdowns'],
    trizepsUeber: ['Trizepsdrücken über Kopf', 'French Press', 'Skull Crusher'],
    dips: ['Dips', 'Trizeps Dips'],
    facepull: ['Face Pulls'],
    reverseFly: ['Reverse Flys Maschine', 'Reverse Butterfly'],
    seitheben: ['Seitheben', 'Seitheben Kabel'],
    frontheben: ['Frontheben'],
    schultern: ['Shrugs', 'Schulterheben'],
    schulterdruecken: ['Schulterdrücken', 'Military Press', 'Überkopfdrücken', 'Arnold Press'],
    klimmzug: ['Klimmzüge', 'Pull-ups', 'Chin Ups'],
    latzug: ['Latzug', 'Lat Pulldown', 'Latziehen eng'],
    fliegende: ['Butterfly', 'Fliegende', 'Cable Crossover'],
    curls: ['Bizepscurls', 'Bizeps Curls Kurzhantel', 'Konzentrationscurls'],
    hammer: ['Hammercurls'],
    langhantelcurls: ['SZ-Curls', 'Bizepscurls Kurzhanteln oder SZ-Stange', 'Langhantelcurls', 'Scottcurls'],
    rueckenstrecker: ['Hyperextensions', 'Rückenstrecker'],
    abduktion: ['Abduktoren', 'Adduktorenmaschine'],
    sandsack: ['Sandsack', 'Boxen'],
    laufen: ['Laufband', 'Crosstrainer'],
    pose: ['Irgendwas Eigenes'],
  };
  const wrong = Object.entries(expected).flatMap(([key, names]) => names.filter((n) => poseFor(n) !== key).map((n) => `${n}: ${poseFor(n)} statt ${key}`));
  expect(wrong).toEqual([]);
  expect(Object.keys(expected).sort()).toEqual(Object.keys(POSES).sort());
});

test('Jede Haltung liefert über die ganze Bewegung gültige Koordinaten', () => {
  const bad = Object.entries(POSES).filter(([, d]) => [0, 0.5, 1].some((t) => { const p = d.at(t); return ![...p.hip, ...p.hand, ...p.foot].every(Number.isFinite); }));
  expect(bad.map(([k]) => k)).toEqual([]);
});
