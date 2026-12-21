// Preview of the raid loot import: fetches the wowtbc.gg loot tables of Hyjal Summit, Barrow Deeps and Onyxia's Lair,
// classifies them with the same rules as the import (classifyRaidLoot_ in src/raidloot.js) and writes raid-loot-preview.md.
// Run again after each rule change: node tools/google_apps_script/scripts/raid-loot-preview.js
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');

var root = path.join(__dirname, '..');
var output = path.join(root, 'raid-loot-preview.md');

function loadRules() {
  var context = vm.createContext({
    // From setup.js, which the three files below need but which needs the whole workbook script.
    normalizeCellString_: function (value) { return value === null || value === undefined ? '' : String(value); }
  });
  ['schema.js', 'bisimport.js', 'raidloot.js'].forEach(function (file) {
    vm.runInContext(fs.readFileSync(path.join(root, 'src', file), 'utf8'), context, { filename: file });
  });
  return context;
}

function cell(text) {
  return String(text).replace(/\|/g, '\\|');
}

// Spec labels in SPEC_COLUMNS order, a whole class written "Guerrier ×3", every spec written "Toutes (28)".
function specsText(rules, labels) {
  if (labels.length === rules.SPEC_COLUMNS.length) {
    return 'Toutes (' + labels.length + ')';
  }
  var parts = [];
  rules.CLASS_SPECS.forEach(function (klass) {
    var all = rules.SPEC_COLUMNS.filter(function (spec) { return spec.className === klass.name; });
    var got = all.filter(function (spec) { return labels.indexOf(spec.label) !== -1; });
    if (got.length && got.length === all.length) {
      parts.push(klass.name + ' ×' + all.length);
    } else {
      got.forEach(function (spec) { parts.push(spec.label); });
    }
  });
  return parts.join(', ');
}

function render(rules, pages, result) {
  var lines = [];
  var placed = result.entries.filter(function (entry) { return entry.labels.length; });
  var manual = result.entries.filter(function (entry) { return !entry.labels.length; });
  lines.push('# Aperçu de l\'import des loots de raid (wowtbc.gg)');
  lines.push('');
  lines.push('Généré par `node tools/google_apps_script/scripts/raid-loot-preview.js` avec les règles de `src/raidloot.js` ' +
    '(les mêmes que Parsimonie > Importer les loots de raid). Ne pas modifier à la main : relancer le script après chaque changement de règle.');
  lines.push('');
  lines.push('- ' + (result.entries.length + result.unknown.length) + ' objets : ' + placed.length + ' avec des spés (statut ' +
    rules.RAID_LOOT_STATUT + ', jetons ' + rules.RAID_LOOT_TOKEN_STATUT + '), ' + (manual.length + result.unknown.length) + ' à attribuer à la main.');
  lines.push('- « Guerrier ×3 » : toutes les spés de la classe ; « Toutes (28) » : toutes les spés.');
  lines.push('- Règle indiquée après les spés quand ce ne sont pas les stats offensives : _(texte)_ mots-clés du texte d\'effet, ' +
    '_(défense)_ stats défensives seules, donc les tanks qui peuvent le porter, _(classe)_ jeton ou relique sans stat offensive, ' +
    '_(choix)_ spés fixées à la main dans RAID_LOOT_OVERRIDES.');
  pages.forEach(function (page) {
    // Items left for manual handling appear only in the last section.
    var entries = placed.filter(function (entry) { return entry.raid === page.label; });
    lines.push('');
    lines.push('## ' + page.label);
    var bosses = [];
    entries.forEach(function (entry) { if (bosses.indexOf(entry.boss) === -1) { bosses.push(entry.boss); } });
    bosses.forEach(function (boss) {
      lines.push('');
      lines.push('### ' + boss);
      lines.push('');
      lines.push('| ID | Objet | Emplacement | Type | Spés (statut) |');
      lines.push('|---:|---|---|---|---|');
      entries.filter(function (entry) { return entry.boss === boss; }).forEach(function (entry) {
        var specs = specsText(rules, entry.labels) + (entry.rule !== 'stats' ? ' _(' + entry.rule + ')_' : '') +
          (entry.statut && entry.statut !== rules.RAID_LOOT_STATUT ? ' **' + entry.statut + '**' : '');
        lines.push('| ' + entry.id + ' | ' + cell(entry.name) + ' | ' + (entry.slot || '—') + ' | ' + (entry.type || '—') + ' | ' + cell(specs) + ' |');
      });
    });
  });
  lines.push('');
  lines.push('## À attribuer à la main');
  lines.push('');
  if (!manual.length && !result.unknown.length) {
    lines.push('Aucun objet.');
  } else {
    lines.push('| ID | Objet | Raid | Boss | Emplacement | Type | Raison |');
    lines.push('|---:|---|---|---|---|---|---|');
    manual.forEach(function (entry) {
      lines.push('| ' + entry.id + ' | ' + cell(entry.name) + ' | ' + entry.raid + ' | ' + cell(entry.boss) + ' | ' + (entry.slot || '—') + ' | ' +
        (entry.type || '—') + ' | ' + entry.reason + ' |');
    });
    result.unknown.forEach(function (entry) {
      lines.push('| ' + entry.id + ' | — | ' + entry.raid + ' | ' + cell(entry.boss) + ' | — | — | absent de gearData (ignoré par l\'import) |');
    });
  }
  lines.push('');
  return lines.join('\n');
}

async function main() {
  var rules = loadRules();
  var pages = [];
  for (var raid of rules.RAID_LOOT_RAIDS) {
    var response = await fetch(rules.RAID_LOOT_URL.replace('{slug}', raid.slug));
    if (response.status !== 200) {
      throw new Error('wowtbc.gg ne répond pas pour ' + raid.label + ' (HTTP ' + response.status + ').');
    }
    pages.push({ label: raid.label, context: rules.raidLootPageContext_(await response.text(), raid.label) });
  }
  var result = rules.classifyRaidLoot_(pages);
  fs.writeFileSync(output, render(rules, pages, result), 'utf8');

  var bossItems = 0;
  pages.forEach(function (page) {
    var loot = Array.isArray(page.context.loot) ? page.context.loot[0] : page.context.loot;
    loot.bosses.forEach(function (boss) { bossItems += (boss.items || []).length; });
  });
  var placed = result.entries.filter(function (entry) { return entry.labels.length; }).length;
  var manual = result.entries.length - placed + result.unknown.length;
  console.log('Écrit ' + path.relative(process.cwd(), output) + ' : ' + (placed + manual) + ' objets (' +
    bossItems + ' entrées de boss), ' + placed + ' avec des spés, ' + manual + ' à attribuer à la main.');
}

main().catch(function (error) {
  console.error(error.message);
  process.exit(1);
});
