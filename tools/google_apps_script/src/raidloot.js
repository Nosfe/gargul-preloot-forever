// Menu action: raid loot tables of WoW Forever from wowtbc.gg, each item ALT for the specs that can use it.
// A spec gets an item when its class can wear or wield it and the item suits the spec, decided in this order:
// numeric offensive stats; else keywords of its effect texts; else, with defensive stats only, every tank spec that can use it;
// else the item is left for manual handling. Defensive stats never decide between specs.
// Re-runnable: items are added once per Objets tab, and a Statut is only written into an empty cell.
// classifyRaidLoot_ holds the rules for both the import and the preview script (scripts/raid-loot-preview.js).
var RAID_LOOT_URL = 'https://wowtbc.gg/page-data/warcraftforever/loot-tables/raids/{slug}/page-data.json';
var RAID_LOOT_RAIDS = [
  { slug: 'hyjal-summit', label: 'Hyjal Summit' },
  { slug: 'barrow-deeps', label: 'Barrow Deeps' },
  { slug: 'onyxia-s-lair', label: 'Onyxia\'s Lair' }
];
var RAID_LOOT_STATUT = 'ALT';
// Statut written for set tokens (owner, 2026-12-11).
var RAID_LOOT_TOKEN_STATUT = 'CLASS_BOUND';
// Forever T1 set tokens (the portal's TOKEN_PIECES_BY_VERSION.forever). Set BIS by hand in Objets, a token shows as BiS on the
// portal but is looted as CLASS_BOUND, so it never counts in the BiS ratio (owner, 2026-12-23).
var TIER_TOKEN_IDS = [279024, 279025, 279026, 279028, 279029, 279030, 279031, 279032, 279033, 279034, 279035, 279036, 279037,
  279038, 279039, 279040, 279041, 279042];

// The loot treatment for an Objets Statut: a tier token marked BIS is looted CLASS_BOUND.
function lootTreatment_(itemID, statut) {
  return statut === 'BIS' && TIER_TOKEN_IDS.indexOf(Number(itemID)) !== -1 ? RAID_LOOT_TOKEN_STATUT : statut;
}
// Document property: { raid: { boss: [item ID, ...] } } of every drop of the T1 raids, written by both imports (they read the
// same loot tables). Only the portal reads it, for the Raid and Boss columns and filters of Objets.
var RAID_LOOT_ORIGINS_PROPERTY = 'itemOrigins';

// wowtbc.gg class names (tokens and class-restricted items) → Classe.
var RAID_LOOT_CLASS_NAMES = {
  'Warrior': 'Guerrier', 'Paladin': 'Paladin', 'Hunter': 'Chasseur', 'Rogue': 'Voleur', 'Priest': 'Prêtre',
  'Shaman': 'Chaman', 'Mage': 'Mage', 'Warlock': 'Démoniste', 'Druid': 'Druide'
};

// Armour each class can wear (a class also wears every lighter type).
var RAID_LOOT_ARMOR = {
  cloth: ['Guerrier', 'Paladin', 'Chasseur', 'Voleur', 'Prêtre', 'Chaman', 'Mage', 'Démoniste', 'Druide'],
  leather: ['Guerrier', 'Paladin', 'Chasseur', 'Voleur', 'Chaman', 'Druide'],
  mail: ['Guerrier', 'Paladin', 'Chasseur', 'Chaman'],
  plate: ['Guerrier', 'Paladin']
};

// Weapon skills of each class on WoW Forever, by wowtbc.gg type; one-hand only where the class has no two-hand version.
// Forever: Rogues wield one-hand axes and Druids polearms; Enhancement does not dual wield; Hunters have no maces.
var RAID_LOOT_WEAPONS = {
  'Guerrier': ['sword', 'axe', 'mace', 'dagger', 'fist weapon', 'polearm', 'staff', 'bow', 'gun', 'crossbow', 'thrown', 'shield'],
  'Paladin': ['sword', 'axe', 'mace', 'polearm', 'shield', 'libram'],
  // Hunters do not use thrown weapons (owner, 2026-12-11).
  'Chasseur': ['sword', 'axe', 'dagger', 'fist weapon', 'polearm', 'staff', 'bow', 'gun', 'crossbow'],
  'Voleur': ['sword:1h', 'axe:1h', 'mace:1h', 'dagger', 'fist weapon', 'bow', 'gun', 'crossbow', 'thrown'],
  'Prêtre': ['mace:1h', 'dagger', 'staff', 'wand'],
  'Chaman': ['axe', 'mace', 'dagger', 'fist weapon', 'staff', 'shield', 'totem'],
  'Mage': ['sword:1h', 'dagger', 'staff', 'wand'],
  'Démoniste': ['sword:1h', 'dagger', 'staff', 'wand'],
  'Druide': ['mace', 'dagger', 'fist weapon', 'polearm', 'staff', 'idol']
};
// Classes that can hold a weapon in the off hand (dual wield).
var RAID_LOOT_DUAL_WIELD = ['Guerrier', 'Voleur', 'Chasseur'];
// Specs that never use a two-hand weapon (owner, 2026-12-11).
var RAID_LOOT_NO_TWO_HAND = ['Guerrier Fureur'];
// Specs that never use a one-hand weapon: one-hand, main hand, off-hand weapon (shields and held-in-off-hand items unaffected).
var RAID_LOOT_NO_ONE_HAND = ['Guerrier Armes', 'Chaman Amélioration'];
// Specs that never use anything in the off hand: shields, off-hand weapons, held-in-off-hand items (Enhancement: two-hand only).
var RAID_LOOT_NO_OFF_HAND = ['Chaman Amélioration'];

// Offensive stat families; every other key is ignored here (defensive keys: see raidLootIsDefensive_; texts: raidLootTextFamilies_).
// phys: strength, agility, attack power; generic: hit, crit, haste (physical or spell);
// spell: damage and healing; dmg: damage only; heal: healing only; school: <school>_damage.
function raidLootStatFamily_(key) {
  if (key === 'strength' || key === 'agility' || key === 'expertise' || /^(ranged_)?attack_power/.test(key)) {
    return 'phys';
  }
  if (key === 'hit' || key === 'crit' || key === 'haste') {
    return 'generic';
  }
  if (key === 'intellect') {
    return 'int';
  }
  if (key === 'spirit') {
    return 'spirit';
  }
  if (key === 'mp5') {
    return 'mp5';
  }
  if (key === 'spell_power') {
    return 'spell';
  }
  if (key === 'spell_healing') {
    return 'heal';
  }
  if (/^spell_damage/.test(key) || key === 'spell_penetration') {
    return 'dmg';
  }
  var school = /^(arcane|fire|frost|holy|nature|shadow)_damage$/.exec(key);
  return school ? 'school:' + school[1] : null;
}

// Per spec: offensive families it wants and the ones that mark the item as made for another role; the rest is neutral.
// An item suits a spec with at least one wanted family and no excluded one.
var RAID_LOOT_PHYSICAL = { want: ['phys', 'generic'], exclude: ['int', 'mp5', 'spell', 'dmg', 'heal', 'school'] };
var RAID_LOOT_FERAL = { want: ['phys', 'generic'], exclude: ['mp5', 'spell', 'dmg', 'heal', 'school'] };
var RAID_LOOT_HUNTER = { want: ['phys', 'generic'], exclude: ['spell', 'dmg', 'heal', 'school'] };
var RAID_LOOT_ENHANCEMENT = { want: ['phys', 'generic'], exclude: ['heal', 'school'], schools: ['nature', 'fire', 'frost'], neutralSchools: true };
var RAID_LOOT_PALADIN_DPS = { want: ['phys', 'generic', 'spell', 'dmg'], exclude: ['heal', 'school'], schools: ['holy'] };
// Healers: spell power with damage equal to healing is a caster stat (owner, 2026-12-11); healing items have healing above damage.
var RAID_LOOT_HEALER = { want: ['int', 'spirit', 'mp5', 'heal', 'generic'], exclude: ['phys', 'school', 'spell'], damageOnlyExcluded: true };
var RAID_LOOT_CASTER = function (schools) {
  return { want: ['int', 'spell', 'dmg', 'generic'], exclude: ['phys', 'heal', 'school'], schools: schools };
};
var RAID_LOOT_PROFILES = {
  'Guerrier Protection': RAID_LOOT_PHYSICAL,
  'Paladin Protection': RAID_LOOT_PALADIN_DPS,
  'Druide Combat farouche (ours)': RAID_LOOT_FERAL,
  'Paladin Sacré': RAID_LOOT_HEALER,
  'Prêtre Discipline': RAID_LOOT_HEALER,
  'Prêtre Sacré': RAID_LOOT_HEALER,
  'Chaman Restauration': RAID_LOOT_HEALER,
  'Druide Restauration': RAID_LOOT_HEALER,
  'Guerrier Armes': RAID_LOOT_PHYSICAL,
  'Guerrier Fureur': RAID_LOOT_PHYSICAL,
  'Paladin Vindicte': RAID_LOOT_PALADIN_DPS,
  'Voleur Assassinat': RAID_LOOT_PHYSICAL,
  'Voleur Combat': RAID_LOOT_PHYSICAL,
  'Voleur Finesse': RAID_LOOT_PHYSICAL,
  'Chaman Amélioration': RAID_LOOT_ENHANCEMENT,
  'Druide Combat farouche (félin)': RAID_LOOT_FERAL,
  'Chasseur Maîtrise des bêtes': RAID_LOOT_HUNTER,
  'Chasseur Précision': RAID_LOOT_HUNTER,
  'Chasseur Survie': RAID_LOOT_HUNTER,
  'Mage Arcanes': RAID_LOOT_CASTER(['arcane', 'fire', 'frost']),
  'Mage Feu': RAID_LOOT_CASTER(['arcane', 'fire', 'frost']),
  'Mage Givre': RAID_LOOT_CASTER(['arcane', 'fire', 'frost']),
  'Démoniste Affliction': RAID_LOOT_CASTER(['shadow', 'fire']),
  'Démoniste Démonologie': RAID_LOOT_CASTER(['shadow', 'fire']),
  'Démoniste Destruction': RAID_LOOT_CASTER(['shadow', 'fire']),
  'Prêtre Ombre': RAID_LOOT_CASTER(['shadow']),
  'Chaman Élémentaire': RAID_LOOT_CASTER(['nature', 'fire', 'frost']),
  'Druide Équilibre': RAID_LOOT_CASTER(['nature', 'arcane'])
};

// Token names → Emplacement (tokens have slot "token").
// Owner's choice per item ID (2026-12-11), applied before any rule: items the rules cannot place well.
var RAID_LOOT_OVERRIDES = {
  278219: ['Chasseur Maîtrise des bêtes', 'Chasseur Précision', 'Chasseur Survie'], // Featherstorm Longbow
  17068: ['Guerrier Fureur', 'Voleur Assassinat', 'Voleur Combat', 'Voleur Finesse'], // Deathbringer
  17075: ['Guerrier Fureur', 'Voleur Assassinat', 'Voleur Combat', 'Voleur Finesse'], // Vis'kag the Bloodletter
  278419: ['Mage Arcanes', 'Mage Feu', 'Mage Givre', 'Démoniste Affliction', 'Démoniste Démonologie', 'Démoniste Destruction',
    'Prêtre Ombre', 'Chaman Élémentaire', 'Druide Équilibre'], // Old Gloomlurker Eye: caster trinket
  278208: ['Guerrier Protection', 'Paladin Protection', 'Druide Combat farouche (ours)'] // Seed of Eternity: tank trinket
};

var RAID_LOOT_TOKEN_SLOTS = [
  [/\b(helm|crown|circlet|hood|cowl)\b/i, 'Tête'],
  [/\b(pauldrons|shoulders|spaulders|mantle)\b/i, 'Épaules'],
  [/\b(chestguard|breastplate|robe|tunic|vest)\b/i, 'Torse'],
  [/\b(bracers|bindings|wristguards)\b/i, 'Poignets'],
  [/\b(gloves|gauntlets|handguards)\b/i, 'Mains'],
  [/\b(belt|girdle|waistguard)\b/i, 'Taille'],
  [/\b(leggings|legguards|legplates|pants)\b/i, 'Jambes'],
  [/\b(boots|sabatons|treads)\b/i, 'Pieds']
];

function importRaidLoot() {
  var ui = SpreadsheetApp.getUi();
  try {
    ui.alert(importRaidLoot_());
  } catch (error) {
    ui.alert('Import des loots de raid impossible :\n' + error.message);
  }
}

function importRaidLoot_() {
  var lists = fetchRaidLootLists_();
  var summary = '';
  applyBatch_(function () {
    var built = buildItemListRequests_(SpreadsheetApp.getActive(), lists);
    summary = 'Loots de raid wowtbc.gg importés (' + RAID_LOOT_RAIDS.map(function (raid) { return raid.label; }).join(', ') +
      ', statut ' + RAID_LOOT_STATUT + ' pour les spés qui peuvent s\'en servir, ' + RAID_LOOT_TOKEN_STATUT + ' pour les jetons) : ' +
      built.addedTotal + ' objet(s) ajouté(s), ' + built.filledTotal + ' statut(s) ajouté(s) sur des objets déjà listés.\n' +
      built.lines.join('\n') + '\nLes statuts déjà remplis n\'ont pas été modifiés.' +
      (lists.skipped.length ? '\n\nSans spé (ni stat ni texte reconnu), à attribuer à la main : ' + lists.skipped.join(', ') + '.' : '');
    return built.requests;
  });
  PropertiesService.getDocumentProperties().setProperty(RAID_LOOT_ORIGINS_PROPERTY, JSON.stringify(lists.origins));
  return summary;
}

// Same shape as fetchForeverBisLists_ plus skipped: item names that no spec gets.
// Every page is fetched and checked before anything is classified or written.
function fetchRaidLootLists_() {
  var pages = RAID_LOOT_RAIDS.map(function (raid) {
    var response = UrlFetchApp.fetch(RAID_LOOT_URL.replace('{slug}', raid.slug), { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) {
      throw new Error('wowtbc.gg ne répond pas pour ' + raid.label + ' (HTTP ' + response.getResponseCode() + ').');
    }
    return { label: raid.label, context: raidLootPageContext_(response.getContentText(), raid.label) };
  });
  return classifyRaidLoot_(pages);
}

// pageContext of a wowtbc.gg loot table page (JSON text), or an error when the format changed.
function raidLootPageContext_(text, label) {
  var context;
  try {
    context = JSON.parse(text).result.pageContext;
  } catch (error) {
    context = null;
  }
  var loot = context && (Array.isArray(context.loot) ? context.loot[0] : context.loot);
  if (!loot || !Array.isArray(loot.bosses) || !Array.isArray(context.gearData)) {
    throw new Error('la page wowtbc.gg ' + label + ' a changé de format, rien n\'a été importé.');
  }
  return context;
}

// Pure: the rules applied to checked pages [{ label, context }], in raid then boss order; an item is classified once.
// Returns { items, specs, skipped } for buildItemListRequests_ and entries for the preview:
// [{ raid, boss, id, name, slot, type, labels, rule, reason }] (rule: stats, texte, défense, classe; reason when labels is empty),
// and unknown: [{ raid, boss, id }] for boss item IDs missing from gearData.
function classifyRaidLoot_(pages) {
  var items = Object.create(null);
  var specs = Object.create(null);
  var skipped = [];
  var entries = [];
  var unknown = [];
  var seen = Object.create(null);
  SPEC_COLUMNS.forEach(function (spec) { specs[spec.label] = []; });

  pages.forEach(function (page) {
    var context = page.context;
    var loot = Array.isArray(context.loot) ? context.loot[0] : context.loot;
    var gear = Object.create(null);
    context.gearData.forEach(function (entry) { gear[entry && entry.id] = entry; });

    loot.bosses.forEach(function (boss) {
      (Array.isArray(boss && boss.items) ? boss.items : []).forEach(function (id) {
        var info = gear[id];
        if (typeof id !== 'number' || !info) {
          unknown.push({ raid: page.label, boss: normalizeCellString_(boss && boss.name).trim(), id: id });
          return;
        }
        if (seen[id]) {
          return;
        }
        seen[id] = true;
        var name = normalizeCellString_(info.name).trim();
        var result = raidLootClassify_(info);
        entries.push({
          raid: page.label, boss: normalizeCellString_(boss.name).trim(), id: id, name: name, slot: result.slot,
          type: info.type ? String(info.type) : '', labels: result.labels, rule: result.rule, reason: result.reason, statut: result.statut
        });
        if (!result.labels.length) {
          skipped.push(name);
          return;
        }
        var other = info.other_stats || {};
        items[id] = { name: name, slot: result.slot, level: Number(other.min_level) || 60 };
        result.labels.forEach(function (label) { specs[label].push({ id: id, statut: result.statut }); });
      });
    });
  });
  unknown = unknown.filter(function (entry, index) {
    return !seen[entry.id] && unknown.map(function (other) { return other.id; }).indexOf(entry.id) === index;
  });
  return { items: items, specs: specs, skipped: skipped, entries: entries, unknown: unknown, origins: raidLootOrigins_(pages) };
}

// Pure: { raid: { boss: [item ID, ...] } } of checked pages [{ label, context }]; an item several bosses drop is under each.
function raidLootOrigins_(pages) {
  var origins = {};
  pages.forEach(function (page) {
    var loot = Array.isArray(page.context.loot) ? page.context.loot[0] : page.context.loot;
    var bosses = origins[page.label] = origins[page.label] || {};
    (Array.isArray(loot && loot.bosses) ? loot.bosses : []).forEach(function (boss) {
      var name = normalizeCellString_(boss && boss.name).trim();
      (Array.isArray(boss && boss.items) ? boss.items : []).forEach(function (id) {
        if (typeof id !== 'number' || !name) {
          return;
        }
        var ids = bosses[name] = bosses[name] || [];
        if (ids.indexOf(id) === -1) {
          ids.push(id);
        }
      });
    });
  });
  return origins;
}

// Emplacement of a wowtbc.gg item, or null (books, quest items).
function raidLootSlot_(info) {
  if (info.slot === 'token') {
    var match = RAID_LOOT_TOKEN_SLOTS.filter(function (entry) { return entry[0].test(String(info.name || '')); })[0];
    return match ? match[1] : null;
  }
  return BIS_IMPORT_SLOTS[info.slot] || null;
}

// { slot, labels, rule, reason } of one item; labels is empty (with a reason) when the item is left for manual handling.
function raidLootClassify_(info) {
  var slot = raidLootSlot_(info);
  var other = info.other_stats || {};
  var restricted = Array.isArray(other.classes) ? other.classes.map(function (name) { return RAID_LOOT_CLASS_NAMES[name]; }) : null;
  var manual = function (reason) { return { slot: slot, labels: [], rule: '', reason: reason }; };
  if (info.slot === 'token' && !restricted) {
    // A token without its classes cannot be placed.
    return manual('jeton sans classes');
  }
  if (!slot) {
    return manual(info.slot === 'token' ? 'jeton sans emplacement reconnu' : 'emplacement inconnu');
  }
  if (RAID_LOOT_OVERRIDES[info.id]) {
    return { slot: slot, labels: RAID_LOOT_OVERRIDES[info.id].slice(), rule: 'choix', reason: '', statut: info.slot === 'token' ? RAID_LOOT_TOKEN_STATUT : RAID_LOOT_STATUT };
  }

  var users = SPEC_COLUMNS.filter(function (spec) {
    return (!restricted || restricted.indexOf(spec.className) !== -1) && raidLootUsableBy_(info, spec.className) &&
      !(info.slot === 'two-hand' && RAID_LOOT_NO_TWO_HAND.indexOf(spec.label) !== -1) &&
      !(raidLootIsOneHandWeapon_(info) && RAID_LOOT_NO_ONE_HAND.indexOf(spec.label) !== -1) &&
      !(info.slot === 'off hand' && RAID_LOOT_NO_OFF_HAND.indexOf(spec.label) !== -1);
  });
  var labelsOf = function (specs) { return specs.map(function (spec) { return spec.label; }); };
  var suiting = function (families) {
    // Tanks get an item with offensive stats only when it also has a tank stat (owner, 2026-12-11).
    var tankStat = raidLootHasTankStat_(info);
    // With a tank stat, strength or agility alone do not make a physical DPS item: it also needs a DPS stat (owner, 2026-12-11).
    var tankOnlyPhysical = tankStat && Boolean(families.phys) && !raidLootHasDpsStat_(info);
    // A spell item reaches the melee DPS only with strength or agility on it; otherwise it is a caster item (owner, 2026-12-11).
    var casterOnly = Object.keys(families).some(function (family) { return /^(spell|dmg|heal|school:.*)$/.test(family); }) &&
        !raidLootHasStrengthOrAgility_(info);
    // Intellect without any physical stat (strength, agility, attack power) is a caster item: no melee DPS, no Hunter (owner, 2026-12-11).
    var intOnly = Boolean(families.int) && !families.phys;
    return labelsOf(users.filter(function (spec) {
      var profile = RAID_LOOT_PROFILES[spec.label];
      if (casterOnly && spec.role === 'Melee DPS') {
        return false;
      }
      if (intOnly && (spec.role === 'Melee DPS' || spec.className === 'Chasseur')) {
        return false;
      }
      if (spec.role === 'Tank') {
        return tankStat && raidLootSuits_(profile, families);
      }
      if (tankOnlyPhysical && profile && profile.want.indexOf('phys') !== -1) {
        return false;
      }
      return raidLootSuits_(profile, families);
    }));
  };
  var result = function (labels, rule, reason) {
    var statut = info.slot === 'token' ? RAID_LOOT_TOKEN_STATUT : RAID_LOOT_STATUT;
    return labels.length ? { slot: slot, labels: labels, rule: rule, reason: '', statut: statut } : manual(reason);
  };

  // Tokens are for every spec of their classes, as CLASS_BOUND.
  if (info.slot === 'token') {
    return result(labelsOf(users), 'classe', 'aucune spé ne peut le porter');
  }
  var families = raidLootWeaponFamilies_(info, raidLootFamilies_(info));
  // Hit, crit or haste alone say nothing of the spec: the effect text decides too (Prism of Duality, owner 2026-12-11).
  if (Object.keys(families).join() === 'generic') {
    Object.keys(raidLootTextFamilies_(info)).forEach(function (family) { families[family] = true; });
  }
  if (Object.keys(families).length) {
    var labels = suiting(families);
    // Physical and caster stats on one item that suits nobody as a whole (Gharalis' Nightmare: attack power and spell damage
    // against undead): it goes to the physical specs and to the casters, each on its own part (owner, 2026-12-11).
    if (!labels.length && families.phys && Object.keys(families).some(function (family) { return /^(spell|dmg|school:.*)$/.test(family); })) {
      var physical = Object.create(null);
      var caster = Object.create(null);
      Object.keys(families).forEach(function (family) {
        (/^(phys|generic)$/.test(family) ? physical : caster)[family] = true;
        if (family === 'generic') {
          caster.generic = true;
        }
      });
      var both = suiting(physical).concat(suiting(caster));
      labels = labelsOf(users.filter(function (spec) { return both.indexOf(spec.label) !== -1; }));
    }
    return result(labels, 'stats', 'aucune spé pour ces stats');
  }
  // Relics without an offensive stat are for every spec of their class, whatever their text.
  if (info.slot === 'relic') {
    return result(labelsOf(users), 'classe', 'aucune spé ne peut le porter');
  }
  var textFamilies = raidLootWeaponFamilies_(info, raidLootTextFamilies_(info));
  if (Object.keys(textFamilies).length) {
    return result(suiting(textFamilies), 'texte', 'aucune spé pour ce texte');
  }
  if (raidLootIsDefensive_(info)) {
    // Defensive-only items are for the tanks (owner, 2026-12-11).
    return result(labelsOf(users.filter(function (spec) { return spec.role === 'Tank'; })), 'défense', 'aucun tank ne peut le porter');
  }
  return manual(raidLootTexts_(info).length ? 'texte non reconnu' : 'aucune stat reconnue');
}

// { family: true } of the item's numeric offensive stats.
function raidLootFamilies_(info) {
  var families = Object.create(null);
  [info.primary_stats, info.secondary_stats].forEach(function (stats) {
    Object.keys(stats || {}).forEach(function (key) {
      var family = raidLootStatFamily_(key);
      if (family && Number(stats[key])) {
        families[family] = true;
      }
    });
  });
  // Damage equal to healing is plain spell power, a caster stat (owner, 2026-12-11: Soulrip Staff); healing above damage stays a healer stat.
  var damage = Number((info.secondary_stats || {}).spell_damage) || 0;
  if (damage && damage === Number((info.secondary_stats || {}).spell_healing)) {
    delete families.dmg;
    delete families.heal;
    families.spell = true;
  }
  return families;
}

// A weapon (not a wand, shield or relic) with offensive stats but none of a caster is a physical weapon (owner, 2026-12-11):
// e.g. a dagger with only hit goes to physical specs, not to casters.
var RAID_LOOT_PHYSICAL_WEAPON_TYPES = ['sword', 'axe', 'mace', 'dagger', 'fist weapon', 'polearm', 'staff', 'bow', 'gun', 'crossbow', 'thrown'];
var RAID_LOOT_CASTER_FAMILIES = /^(int|mp5|spell|dmg|heal|school:.*)$/;
function raidLootWeaponFamilies_(info, families) {
  var keys = Object.keys(families);
  if (keys.length && RAID_LOOT_PHYSICAL_WEAPON_TYPES.indexOf(String(info.type || '').toLowerCase()) !== -1 &&
    !keys.some(function (family) { return RAID_LOOT_CASTER_FAMILIES.test(family); })) {
    families.phys = true;
  }
  return families;
}

// Effect texts of the item (equip_*, use_*, onhit_*).
function raidLootTexts_(info) {
  var texts = [];
  [info.primary_stats, info.secondary_stats].forEach(function (stats) {
    Object.keys(stats || {}).forEach(function (key) {
      if (/^(equip|use|onhit)_\d+$/.test(key) && typeof stats[key] === 'string') {
        texts.push(stats[key]);
      }
    });
  });
  return texts;
}

// Effect text keywords (English, as on wowtbc.gg) → family, most specific first; a matched phrase is removed
// before the next keywords are tried, so "damage and healing" is not also read as healing or as damage.
var RAID_LOOT_TEXT_KEYWORDS = [
  [/\bdamage and healing\b|\bcasting speed\b/gi, 'spell'],
  [/\b(arcane|fire|frost|holy|nature|shadow) (spells|spell damage)\b/gi, 'school'],
  [/\b(spell|magical) damage\b|\bdamage done by (magical )?spells\b|\bharmful spell ?cast\b/gi, 'dmg'],
  [/\bhealing\b(?! received)/gi, 'heal'],
  [/\b(ranged )?attack power\b|\bstrength\b|\bagility\b|\battack speed\b/gi, 'phys'],
  [/\bintellect\b/gi, 'int'],
  [/\bmana (per|every) 5\b|\brestores? \d+ mana\b/gi, 'mp5'],
  [/\bcritical strikes?\b|\bchance to hit\b|\bhit rating\b|\bhaste\b/gi, 'generic']
];

// { family: true } read from the item's effect texts; used only when the item has no numeric offensive stat.
function raidLootTextFamilies_(info) {
  var families = Object.create(null);
  raidLootTexts_(info).forEach(function (text) {
    RAID_LOOT_TEXT_KEYWORDS.forEach(function (entry) {
      text = text.replace(entry[0], function (match, school) {
        families[entry[1] === 'school' ? 'school:' + school.toLowerCase() : entry[1]] = true;
        return ' ';
      });
    });
  });
  return families;
}

// True when the item has a numeric defensive stat (stamina, resistances, defense, dodge, parry, block, hp5, armour).
// True when the item has a tank stat: defense, dodge, parry, block rating or value, or a shield's block (stamina alone is not one).
function raidLootHasTankStat_(info) {
  var found = false;
  [info.primary_stats, info.secondary_stats].forEach(function (stats) {
    Object.keys(stats || {}).forEach(function (key) {
      if (/^(defense|dodge|parry|block_rating|block_value)$/.test(key) && Number(stats[key])) {
        found = true;
      }
    });
  });
  return found || Boolean(Number((info.special_stats || {}).block));
}

// True when the item has a physical DPS stat: attack power, hit, crit or haste (numeric; expertise is not one), or an attack power,
// attack speed, crit, hit or haste effect text.
function raidLootHasDpsStat_(info) {
  var found = false;
  [info.primary_stats, info.secondary_stats].forEach(function (stats) {
    Object.keys(stats || {}).forEach(function (key) {
      if ((/^(ranged_)?attack_power/.test(key) || /^(hit|crit|haste)$/.test(key)) && Number(stats[key])) {
        found = true;
      }
    });
  });
  return found || raidLootTexts_(info).some(function (text) {
    return /\b(ranged )?attack power\b|\battack speed\b|\bcritical strikes?\b|\bchance to hit\b|\bhit rating\b|\bhaste\b/i.test(text);
  });
}

// True when the item has strength or agility, as a number or in its effect text.
function raidLootHasStrengthOrAgility_(info) {
  var numeric = [info.primary_stats, info.secondary_stats].some(function (stats) {
    return Boolean(stats) && (Number(stats.strength) > 0 || Number(stats.agility) > 0);
  });
  return numeric || raidLootTexts_(info).some(function (text) { return /\b(strength|agility)\b/i.test(text); });
}

function raidLootIsDefensive_(info) {
  var defensive = false;
  [info.primary_stats, info.secondary_stats].forEach(function (stats) {
    Object.keys(stats || {}).forEach(function (key) {
      if ((key === 'stamina' || /_resistance$/.test(key) || /^(defense|dodge|parry|block_rating|block_value|hp5)$/.test(key)) &&
        Number(stats[key])) {
        defensive = true;
      }
    });
  });
  var special = info.special_stats || {};
  return defensive || Boolean(Number(special.armor) || Number(special.block));
}

// One-hand, main-hand, or off-hand weapon (an off-hand item with a weapon type other than shield).
function raidLootIsOneHandWeapon_(info) {
  var type = String(info.type || '').toLowerCase();
  return info.slot === 'one-hand' || info.slot === 'main hand' || (info.slot === 'off hand' && type !== '' && type !== 'shield');
}

function raidLootUsableBy_(info, className) {
  var type = String(info.type || '').toLowerCase();
  if (RAID_LOOT_ARMOR[type]) {
    return RAID_LOOT_ARMOR[type].indexOf(className) !== -1;
  }
  if (!type) {
    // Rings, necks, cloaks, trinkets, held-in-off-hand items.
    return true;
  }
  var skills = RAID_LOOT_WEAPONS[className] || [];
  var wields = skills.indexOf(type) !== -1 || (info.slot !== 'two-hand' && skills.indexOf(type + ':1h') !== -1);
  // A weapon made for the off hand needs dual wield; shields do not.
  if (wields && info.slot === 'off hand' && type !== 'shield') {
    return RAID_LOOT_DUAL_WIELD.indexOf(className) !== -1;
  }
  return wields;
}

function raidLootSuits_(profile, families) {
  if (!profile) {
    return false;
  }
  var wanted = false;
  var excluded = false;
  Object.keys(families).forEach(function (family) {
    var school = family.indexOf('school:') === 0 ? family.slice(7) : null;
    if (school) {
      if ((profile.schools || []).indexOf(school) !== -1) {
        wanted = wanted || !profile.neutralSchools;
      } else if (profile.exclude.indexOf('school') !== -1) {
        excluded = true;
      }
      return;
    }
    if (profile.want.indexOf(family) !== -1) {
      wanted = true;
    }
    if (profile.exclude.indexOf(family) !== -1) {
      excluded = true;
    }
  });
  // Healers: damage-only spell power marks a caster item, unless the item also has healing.
  if (profile.damageOnlyExcluded && families.dmg && !families.heal) {
    excluded = true;
  }
  return wanted && !excluded;
}
