// Real headlines from November and December 2026, labelled by hand: is this harm on the ground?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBadNews } from '../src/lib/news-rules.mjs';

const HARM = [
  "Galamsey's impact: deadly mining pits, dying farms in Okroase",
  'Galamsey on Pra River threatens Sekyere Hemang Water Treatment Plant',
  'Galamsey pits threaten Accra-Kumasi bypasses, engineers warn',
  'Galamsey: NAIMOS destroys 110 chanfang machines, seizes three excavators in nationwide operations',
  'NAIMOS raids six galamsey sites along River Tano, arrests foreign nationals',
  'In Okroase, galamsey is recruiting its own victims',
  '8 arrested, granted GH¢500,000 bail each over galamsey in Pra Anum Forest',
  'Armed illegal miners turned us away from Atewa Forest at gunpoint – Erastus Asare Donkor',
  'Death toll in Manso Kaniago NAIMOS shooting rises to seven',
  'Body of mining site guard found in Pra River after alleged NAIMOS chase',
  'Galamsey is costing Twifo Oil Palm Plantation its workers and its water, MD says',
  // Not real headlines: wordings the rules must also catch
  'Illegal miners destroy cocoa farms at Tarkwa',
  'Soldiers seize 12 excavators at Obuasi',
  'NAIMOS arrests 20 at galamsey site in Tarkwa',
  'Police shoot two at galamsey site',
  'Farmers lose cocoa farms to galamsey at Samreboi',
  'Two dead in galamsey pit collapse, police launch probe',
  'Three killed in galamsey pit at Obuasi; police begin probe',
];
const TALK = [
  'Forestry Commission honours Jema anti-galamsey group and Western regional manager',
  'Pupils in Assin North vow to end galamsey through house-to-house drive',
  'Armah-Kofi Buah says forest reserves are clear of galamsey after 8,900-hectare loss',
  'Ghana Lands Minister Says Forest Reserves Are Free of Galamsey After 8,900-Hectare Loss',
  'TUC declares 2027 watershed year to defeat galamsey',
  'NPP demands cocoa arrears, galamsey action',
  "Wontumi's conviction should warn politicians against galamsey",
  "Mahama's catastrophic failure on galamsey – Musah Superior writes",
  'Democracy Hub to take citizens to see galamsey damage in Eastern Region on 30 December',
  'Ashigbey says nothing justifies zero prosecutions from 499 galamsey arrests',
  'Minerals Commission opens Kyebi office but says no building can end galamsey by itself',
  'Galamsey allegations: Yammin threatens to sue his own government',
  'Otumfuo pledges to print Paediatric Society book on galamsey harm to children',
  "Let Ghana Water publish turbidity levels again, NPP's Egyapa Mercer tells government",
  'Galamsey: What happened to the constant update on deformed babies, water turbidity levels? - Kwasi Kwarteng quizzes',
  'Soldier promoted over galamsey bribe gives GH¢10,000 to GAF Special Needs Centre',
  'Wassa Amenfi West to convert 2.5-acre galamsey site into modern market',
  'Measure galamsey fight by environmental recovery, not arrests — Environmental policy analyst',
  'Kwame Jantuah calls for arrest of chiefs who obstruct galamsey fight',
  'Manso Akataniase chief says he is involved in galamsey',
  'Galamsey Crackdown: Forestry Commission retakes 9 forest reserves',
  'Poultry sector can help curb galamsey – Yaw Ofori',
];

for (const h of HARM) test(`shown: ${h}`, () => assert.equal(isBadNews(h), true));
for (const h of TALK) test(`left out: ${h}`, () => assert.equal(isBadNews(h), false));
