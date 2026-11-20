// Menu action: pre-raid BiS lists of WoW Forever from wowtbc.gg, per slot the chosen item as BIS and the next ones as ALT.
// Re-runnable: listed items are added once per Objets tab, and a Statut is only written into an empty cell.
var BIS_IMPORT_URL = 'https://wowtbc.gg/page-data/warcraftforever/bis-list/{slug}/page-data.json';
// The "Pre Raid" tab of the site (the other one, "pre-raid-realistic", leaves out the hardest items).
var BIS_IMPORT_LIST = 'pre-raid';
// Alternatives kept as ALT after the chosen item, per slot.
var BIS_IMPORT_ALT_COUNT = 3;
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
  return summary;
}

// { items: { id: { name, slot, level } }, specs: { label: [{ id, statut }, ...] } } read from every spec page.
function fetchForeverBisLists_() {
  var items = Object.create(null);
  var specs = Object.create(null);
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
    var gear = Object.create(null);
    context.gearData.forEach(function (entry) { gear[entry.id] = entry; });
    var statutById = Object.create(null);
    var order = [];
    // Slots like "finger 1", "trinket 2", "weapon", "off hand": each list starts with the chosen item.
    Object.keys(lists).forEach(function (listSlot) {
      var listKey = listSlot.replace(/\s+\d+$/, '');
      (Array.isArray(lists[listSlot]) ? lists[listSlot] : []).filter(function (entry) {
        var info = gear[entry && entry.id] || {};
        return entry && typeof entry.id === 'number' &&
          !(info.source_type === 'Honor Vendor' && BIS_IMPORT_EXCLUDED_PVP.test(String(info.name || entry.name || '')));
      }).slice(0, 1 + BIS_IMPORT_ALT_COUNT).forEach(function (entry, index) {
        var id = entry.id;
        var info = gear[id] || {};
        // A one-hand weapon chosen for the off hand (dual wield) sits in Main gauche.
        var slot = listKey === 'off hand' && info.slot === 'one-hand' ? 'Main gauche' : BIS_IMPORT_SLOTS[info.slot] || BIS_IMPORT_SLOTS[listKey];
        if (!slot) {
          return;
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
        // BIS in one list (e.g. second ring) wins over ALT in another.
        if (index === 0 || statutById[id] !== 'BIS') {
          statutById[id] = index === 0 ? 'BIS' : 'ALT';
        }
      });
    });
    specs[BIS_IMPORT_SPECS[slug]] = order.map(function (id) { return { id: id, statut: statutById[id] }; });
  });
  return { items: items, specs: specs };
}

// Per Objets tab: new rows below the last item (by slot, then acquisition level), and the Statut in the empty cells of listed items.
function buildBisImportRequests_(spreadsheet, lists) {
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

  return {
    requests: requests,
    summary: 'BiS pré-raid wowtbc.gg importés (BIS + ' + BIS_IMPORT_ALT_COUNT + ' ALT par emplacement, sans PvP rang 13/14) : ' +
      addedTotal + ' objet(s) ajouté(s), ' + filledTotal + ' statut(s) ajouté(s) sur des objets déjà listés.\n' + lines.join('\n') +
      '\nLes statuts déjà remplis n\'ont pas été modifiés.'
  };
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
  return 'Objets vidés : ' + count + ' objet(s) effacé(s) des onglets Objets.';
}
