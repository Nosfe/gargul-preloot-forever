// Menu action: T1 BiS lists of WoW Forever from wowtbc.gg, per slot the chosen item and the sim's equals as BIS, every other listed item from the T1 raids as ALT.
// Re-runnable: listed items are added once per Objets tab, and a Statut is only written into an empty cell.
var BIS_IMPORT_URL = 'https://wowtbc.gg/page-data/warcraftforever/bis-list/{slug}/page-data.json';
// The "T1" tab of the site (owner, 2026-12-21; the other tabs are "pre-raid" and "pre-raid-realistic").
var BIS_IMPORT_LIST = 't1';
// Alternatives the sim rates "Equals" (delta 0) right after the chosen item are BIS too, at most this many (owner, 2026-12-21).
var BIS_IMPORT_EQUAL_COUNT = 2;
// ALT items come from the T1 raids only, as wowtbc.gg names their source (owner, 2026-12-21); a BIS item may come from anywhere.
var BIS_IMPORT_ALT_SOURCES = ['Hyjal Summit', 'Barrow Deeps', 'Onyxia\'s Lair'];
// Document property: { "Classe Spé": [token ID, ...] } of the tokens whose tier piece is BiS for the spec. Only the portal's
// BiS List reads it, to show the piece; the token's Statut stays CLASS_BOUND, so it never counts as a BiS loot.
var BIS_TOKENS_PROPERTY = 'bisTokens';
// Document property: { "Classe Spé": [item ID, ...] } of the weapons BIS in the spec's off-hand list. The Emplacement is one per item
// for every spec, so the portal's BiS List reads this to put a spec's off-hand weapons in Main gauche and the others in Arme.
var BIS_OFF_HANDS_PROPERTY = 'bisOffHands';
// Document property: { item ID: source } of the listed items that do not drop in a T1 raid (craft, reputation, currency, quest,
// dungeon...). They are never looted, so the portal's BiS List shows the source in Looté instead of a mark.
var BIS_SOURCES_PROPERTY = 'bisSources';
var BIS_IMPORT_PROFESSIONS = {
  'Alchemy': 'Alchimie', 'Blacksmithing': 'Forge', 'Enchanting': 'Enchantement', 'Engineering': 'Ingénierie',
  'Jewelcrafting': 'Joaillerie', 'Leatherworking': 'Travail du cuir', 'Tailoring': 'Couture'
};
// PvP rank 13 and 14 rewards (Warlord / Field Marshal armour, High Warlord / Grand Marshal weapons) are left out.
var BIS_IMPORT_EXCLUDED_PVP = /\b(High Warlord|Warlord|Field Marshal|Grand Marshal)'s\b/;

// wowtbc.gg page → sheet spec column (shockadin-paladin has no column).
var BIS_IMPORT_SPECS = {
  'protection-warrior': 'Guerrier Protection',
  'protection-paladin': 'Paladin Protection',
  'feral-tank-druid': 'Druide Combat farouche (ours)',
  'holy-paladin': 'Paladin Sacré',
  'discipline-priest': 'Prêtre Discipline',
  'holy-priest': 'Prêtre Sacré',
  'restoration-shaman': 'Chaman Restauration',
  'restoration-druid': 'Druide Restauration',
  'arms-warrior': 'Guerrier Armes',
  'fury-warrior': 'Guerrier Fureur',
  'retribution-paladin': 'Paladin Vindicte',
  'assassination-rogue': 'Voleur Assassinat',
  'combat-rogue': 'Voleur Combat',
  'subtlety-rogue': 'Voleur Finesse',
  'enhancement-shaman': 'Chaman Amélioration',
  'feral-dps-druid': 'Druide Combat farouche (félin)',
  'beast-mastery-hunter': 'Chasseur Maîtrise des bêtes',
  'marksmanship-hunter': 'Chasseur Précision',
  'survival-hunter': 'Chasseur Survie',
  'arcane-mage': 'Mage Arcanes',
  'fire-mage': 'Mage Feu',
  'frost-mage': 'Mage Givre',
  'affliction-warlock': 'Démoniste Affliction',
  'demonology-warlock': 'Démoniste Démonologie',
  'destruction-warlock': 'Démoniste Destruction',
  'shadow-priest': 'Prêtre Ombre',
  'elemental-shaman': 'Chaman Élémentaire',
  'balance-druid': 'Druide Équilibre'
};

// Item slot (or, failing that, the list slot) → Emplacement.
var BIS_IMPORT_SLOTS = {
  'head': 'Tête', 'neck': 'Cou', 'shoulder': 'Épaules', 'back': 'Dos', 'chest': 'Torse', 'wrist': 'Poignets',
  'hands': 'Mains', 'waist': 'Taille', 'legs': 'Jambes', 'feet': 'Pieds', 'finger': 'Doigt', 'trinket': 'Bijou',
  'two-hand': 'Arme', 'main hand': 'Arme', 'main-hand': 'Arme', 'one-hand': 'Arme', 'weapon': 'Arme',
  'off hand': 'Main gauche', 'off-hand': 'Main gauche', 'held in off-hand': 'Main gauche',
  'ranged': 'Distance', 'thrown': 'Distance', 'relic': 'Relique'
};

function importForeverBis() {
  var ui = SpreadsheetApp.getUi();
  try {
    ui.alert(importForeverBis_());
  } catch (error) {
    ui.alert('Import des BiS impossible :\n' + error.message);
  }
}

function importForeverBis_() {
  var lists = fetchForeverBisLists_();
  var summary = '';
  applyBatch_(function () {
    var built = buildBisImportRequests_(SpreadsheetApp.getActive(), lists);
    summary = built.summary;
    return built.requests;
  });
  PropertiesService.getDocumentProperties().setProperty(BIS_TOKENS_PROPERTY, JSON.stringify(lists.bisTokens));
  PropertiesService.getDocumentProperties().setProperty(BIS_OFF_HANDS_PROPERTY, JSON.stringify(lists.bisOffHands));
  PropertiesService.getDocumentProperties().setProperty(BIS_SOURCES_PROPERTY, JSON.stringify(lists.bisSources));
  PropertiesService.getDocumentProperties().setProperty(RAID_LOOT_ORIGINS_PROPERTY, JSON.stringify(lists.origins));
  return summary;
}

// The raid loot tables (raidloot.js): set tokens of the T1 raids [{ id, name, source, slot, classes }], and the boss of every drop.
function fetchBisImportRaidTables_() {
  var tokens = [];
  var pages = [];
  RAID_LOOT_RAIDS.forEach(function (raid) {
    var response = UrlFetchApp.fetch(RAID_LOOT_URL.replace('{slug}', raid.slug), { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) {
      throw new Error('wowtbc.gg ne répond pas pour ' + raid.label + ' (HTTP ' + response.getResponseCode() + ').');
    }
    var context = raidLootPageContext_(response.getContentText(), raid.label);
    pages.push({ label: raid.label, context: context });
    context.gearData.forEach(function (info) {
      var classes = (info.other_stats || {}).classes;
      if (info.slot === 'token' && Array.isArray(classes)) {
        tokens.push({ id: info.id, name: normalizeCellString_(info.name).trim(), source: info.source, slot: raidLootSlot_(info), classes: classes });
      }
    });
  });
  return { tokens: tokens, origins: raidLootOrigins_(pages) };
}

// The token that drops instead of this set piece: same boss, same slot, a class in common (owner, 2026-12-21); else null.
function bisImportTokenFor_(info, slot, tokens) {
  var classes = (info.other_stats || {}).classes;
  if (!info.set || !info.source || !Array.isArray(classes)) {
    return null;
  }
  return tokens.filter(function (token) {
    return token.source === info.source && token.slot === slot &&
      classes.some(function (name) { return token.classes.indexOf(name) !== -1; });
  })[0] || null;
}

// { items: { id: { name, slot, level } }, specs: { label: [{ id, statut }, ...] } } read from every spec page.
// A set piece that drops as a token is listed as its token, so the list matches what the boss drops.
function fetchForeverBisLists_() {
  var items = Object.create(null);
  var specs = Object.create(null);
  var bisTokens = Object.create(null);
  var bisOffHands = Object.create(null);
  var bisSources = Object.create(null);
  var raidTables = null;
  Object.keys(BIS_IMPORT_SPECS).forEach(function (slug) {
    var response = UrlFetchApp.fetch(BIS_IMPORT_URL.replace('{slug}', slug), { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) {
      throw new Error('wowtbc.gg ne répond pas pour ' + slug + ' (HTTP ' + response.getResponseCode() + ').');
    }
    var context;
    try {
      context = JSON.parse(response.getContentText()).result.pageContext;
    } catch (error) {
      context = null;
    }
    var lists = context && context.bisList && context.bisList[BIS_IMPORT_LIST] && context.bisList[BIS_IMPORT_LIST].gear;
    if (!lists || !Array.isArray(context.gearData)) {
      throw new Error('la page wowtbc.gg ' + slug + ' a changé de format, rien n\'a été importé.');
    }
    // The raid loot tables, for the tokens, once the first spec page is known to be readable.
    raidTables = raidTables || fetchBisImportRaidTables_();
    var tokens = raidTables.tokens;
    var gear = Object.create(null);
    context.gearData.forEach(function (entry) { gear[entry.id] = entry; });
    var statutById = Object.create(null);
    var order = [];
    var offHands = bisOffHands[BIS_IMPORT_SPECS[slug]] = [];
    // Slots like "finger 1", "trinket 2", "weapon", "off hand": each list starts with the chosen item.
    Object.keys(lists).forEach(function (listSlot) {
      var listKey = listSlot.replace(/\s+\d+$/, '');
      var kept = (Array.isArray(lists[listSlot]) ? lists[listSlot] : []).filter(function (entry) {
        var info = gear[entry && entry.id] || {};
        return entry && typeof entry.id === 'number' &&
          !(info.source_type === 'Honor Vendor' && BIS_IMPORT_EXCLUDED_PVP.test(String(info.name || entry.name || '')));
      });
      // The chosen item, then the "Equals" that follow it without a break (delta 0), up to BIS_IMPORT_EQUAL_COUNT.
      var bisCount = 1;
      while (bisCount < kept.length && bisCount <= BIS_IMPORT_EQUAL_COUNT && kept[bisCount].delta === 0) {
        bisCount += 1;
      }
      // Every other listed alternative from a T1 raid is ALT (owner, 2026-12-21: the whole list, PvP rank 13-14 aside).
      kept.forEach(function (entry, index) {
        var id = entry.id;
        var info = gear[id] || {};
        if (index >= bisCount && BIS_IMPORT_ALT_SOURCES.indexOf(info.source_type) === -1) {
          return;
        }
        // A one-hand weapon chosen for the off hand (dual wield) sits in Main gauche.
        var slot = listKey === 'off hand' && info.slot === 'one-hand' ? 'Main gauche' : BIS_IMPORT_SLOTS[info.slot] || BIS_IMPORT_SLOTS[listKey];
        if (!slot) {
          return;
        }
        var token = bisImportTokenFor_(info, slot, tokens);
        if (token) {
          id = token.id;
          info = { name: token.name, other_stats: { min_level: 60 } };
        }
        if (!token && BIS_IMPORT_ALT_SOURCES.indexOf(info.source_type) === -1) {
          bisSources[id] = bisImportSourceLabel_(info);
        }
        if (listKey === 'off hand' && index < bisCount && offHands.indexOf(id) === -1) {
          offHands.push(id);
        }
        if (!items[id]) {
          // Level from which the item can be obtained: required level, else quest level, else unknown (60).
          var other = info.other_stats || {};
          var level = Number(other.min_level) || Number(other.quest_level) || 60;
          items[id] = { name: normalizeCellString_(info.name || entry.name).trim(), slot: slot, level: level };
        }
        if (!statutById[id]) {
          order.push(id);
        }
        // A token is always CLASS_BOUND, even for a BIS tier piece (owner, 2026-12-21).
        // Otherwise BIS in one list (e.g. second ring) wins over ALT in another.
        if (token) {
          statutById[id] = RAID_LOOT_TOKEN_STATUT;
          var listed = bisTokens[BIS_IMPORT_SPECS[slug]] = bisTokens[BIS_IMPORT_SPECS[slug]] || [];
          if (index < bisCount && listed.indexOf(id) === -1) {
            listed.push(id);
          }
        } else if (index < bisCount || statutById[id] !== 'BIS') {
          statutById[id] = index < bisCount ? 'BIS' : 'ALT';
        }
      });
    });
    specs[BIS_IMPORT_SPECS[slug]] = order.map(function (id) { return { id: id, statut: statutById[id] }; });
  });
  return { items: items, specs: specs, bisTokens: bisTokens, bisOffHands: bisOffHands, bisSources: bisSources, origins: raidTables ? raidTables.origins : {} };
}

// How an item outside the T1 raids is obtained, in French, from wowtbc.gg source_type and source.
function bisImportSourceLabel_(info) {
  var type = normalizeCellString_(info.source_type).trim();
  var source = normalizeCellString_(info.source).trim();
  var detail = function (separator, text) { return text ? separator + text : ''; };
  if (type === 'Crafted') {
    return 'Craft' + detail(' ', source ? '(' + (BIS_IMPORT_PROFESSIONS[source] || source) + ')' : '');
  }
  if (/^Quest/.test(type)) {
    return 'Quête' + detail(' : ', source);
  }
  if (type === 'Reputation') {
    return 'Réputation' + detail(' : ', source);
  }
  if (type === 'Honor Vendor') {
    return 'Honneur (PvP)';
  }
  var price = type.match(/^(\d+)\s+(.+)$/);
  if (price) {
    return 'Monnaie : ' + price[1] + ' ' + price[2] + detail(' ', source ? '(' + source + ')' : '');
  }
  if (!type) {
    return !source || /world drop/i.test(source) ? 'Drop aléatoire' : source;
  }
  return 'Drop : ' + type + detail(' ', source ? '(' + source + ')' : '');
}

function buildBisImportRequests_(spreadsheet, lists) {
  var built = buildItemListRequests_(spreadsheet, lists);
  return {
    requests: built.requests,
    summary: 'BiS T1 wowtbc.gg importés (BIS et « Equals » en BIS, le reste de la liste en ALT s\'il vient de ' + BIS_IMPORT_ALT_SOURCES.join(', ') + ', pièces de set remplacées par leur jeton, sans PvP rang 13/14) : ' +
      built.addedTotal + ' objet(s) ajouté(s), ' + built.filledTotal + ' statut(s) ajouté(s) sur des objets déjà listés.\n' + built.lines.join('\n') +
      '\nLes statuts déjà remplis n\'ont pas été modifiés.'
  };
}

// Per Objets tab: new rows below the last item (by slot, then acquisition level), and the Statut in the empty cells of listed items.
// lists: { items: { id: { name, slot, level } }, specs: { label: [{ id, statut }, ...] } }.
function buildItemListRequests_(spreadsheet, lists) {
  var requests = [];
  var addedTotal = 0;
  var filledTotal = 0;
  var lines = [];

  ITEM_TABS.forEach(function (itemTab) {
    var sheet = snapshotSheet_(spreadsheet, itemTab.name);
    var sheetId = sheet.getSheetId();
    var rows = sheet.getDataRange().getValues();
    var specs = SPEC_COLUMNS.filter(function (spec) { return spec.role === itemTab.role; });
    var rowIndexById = Object.create(null);
    var last = 2;
    for (var rowIndex = 3; rowIndex < rows.length; rowIndex += 1) {
      var id = parseInteger_((rows[rowIndex] || [])[0]);
      if (id !== null) {
        if (rowIndexById[id] === undefined) {
          rowIndexById[id] = rowIndex;
        }
        last = rowIndex;
      }
    }

    var listedBy = Object.create(null);
    var newIds = [];
    specs.forEach(function (spec, specIndex) {
      (lists.specs[spec.label] || []).forEach(function (entry) {
        var id = entry.id;
        if (!listedBy[id]) {
          listedBy[id] = Object.create(null);
          if (rowIndexById[id] === undefined) {
            newIds.push(id);
          }
        }
        listedBy[id][specIndex] = entry.statut;
      });
    });

    var filled = 0;
    Object.keys(rowIndexById).forEach(function (id) {
      Object.keys(listedBy[id] || {}).forEach(function (specIndex) {
        var row = rowIndexById[id];
        var column = OBJETS_FIRST_SPEC_COLUMN + Number(specIndex) * 2;
        if (normalizeCellString_((rows[row] || [])[column]).trim()) {
          return;
        }
        requests.push({
          updateCells: {
            start: { sheetId: sheetId, rowIndex: row, columnIndex: column },
            rows: [{ values: [{ userEnteredValue: { stringValue: listedBy[id][specIndex] } }] }],
            fields: 'userEnteredValue'
          }
        });
        filled += 1;
      });
    });

    var listOrder = newIds.slice();
    newIds.sort(function (left, right) {
      return ITEM_SLOTS.indexOf(lists.items[left].slot) - ITEM_SLOTS.indexOf(lists.items[right].slot) ||
        (lists.items[left].level || 60) - (lists.items[right].level || 60) || listOrder.indexOf(left) - listOrder.indexOf(right);
    });
    if (newIds.length) {
      requests.push({
        updateCells: {
          start: { sheetId: sheetId, rowIndex: last + 1, columnIndex: 0 },
          rows: newIds.map(function (id) {
            var values = [
              { userEnteredValue: { numberValue: Number(id) } },
              { userEnteredValue: { stringValue: lists.items[id].name } },
              { userEnteredValue: { stringValue: lists.items[id].slot } }
            ];
            specs.forEach(function (spec, specIndex) {
              var statut = listedBy[id][specIndex];
              values.push(statut ? { userEnteredValue: { stringValue: statut } } : {});
              values.push({});
            });
            return { values: values };
          }),
          fields: 'userEnteredValue'
        }
      });
    }

    addedTotal += newIds.length;
    filledTotal += filled;
    lines.push(itemTab.name + ' : ' + newIds.length + ' objet(s) ajouté(s)' + (filled ? ', ' + filled + ' statut(s) ajouté(s)' : '') + '.');
  });

  return { requests: requests, addedTotal: addedTotal, filledTotal: filledTotal, lines: lines };
}

// Menu action: empties every Objets tab below its header, after a confirmation.
function clearAllItems() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert('Vider tous les objets',
    'Toutes les lignes des onglets Objets (ID, nom, emplacement, statuts et gains) seront effacées. Continuer ?', ui.ButtonSet.OK_CANCEL);
  if (answer !== ui.Button.OK) {
    return;
  }
  try {
    ui.alert(clearAllItems_());
  } catch (error) {
    ui.alert('Vidage des objets impossible :\n' + error.message);
  }
}

function clearAllItems_() {
  var count = 0;
  applyBatch_(function () {
    var spreadsheet = SpreadsheetApp.getActive();
    var configRow = requireCurrentLayout_(snapshotSheet_(spreadsheet, 'Config').getDataRange().getValues(), 'Config')[1] || [];
    if (normalizeCellString_(configRow[columnOf_(tabByName_('Config'), 'openRaidId')]).trim()) {
      throw new Error('un raid est démarré : les objets servent à sa fin, terminez-le ou annulez-le d\'abord.');
    }
    return ITEM_TABS.map(function (itemTab) {
      var sheet = snapshotSheet_(spreadsheet, itemTab.name);
      count += sheet.getDataRange().getValues().slice(3).filter(function (row) { return parseInteger_((row || [])[0]) !== null; }).length;
      return { updateCells: { range: { sheetId: sheet.getSheetId(), startRowIndex: 3 }, fields: 'userEnteredValue' } };
    });
  });
  PropertiesService.getDocumentProperties().deleteProperty(BIS_TOKENS_PROPERTY);
  PropertiesService.getDocumentProperties().deleteProperty(BIS_OFF_HANDS_PROPERTY);
  PropertiesService.getDocumentProperties().deleteProperty(BIS_SOURCES_PROPERTY);
  PropertiesService.getDocumentProperties().deleteProperty(RAID_LOOT_ORIGINS_PROPERTY);
  return 'Objets vidés : ' + count + ' objet(s) effacé(s) des onglets Objets.';
}
