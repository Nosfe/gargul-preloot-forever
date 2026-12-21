// Simple trigger: builds the owner menu each time the workbook opens.
function onOpen() {
  var ui = SpreadsheetApp.getUi();

  ui
    .createMenu('Parsimonie')
    .addSubMenu(
      ui.createMenu('Raid')
        .addItem('Démarrer (exporter le snapshot)', 'exportRaidSnapshot')
        .addItem('Terminer', 'endRaid')
        .addItem('Annuler', 'cancelOpenRaid')
        .addItem('Supprimer', 'deleteRaid')
    )
    .addSubMenu(
      ui.createMenu('Configuration')
        .addItem('Rafraîchir le classeur', 'setUpWorkbook')
        .addItem('Identifiants WCL', 'setWclCredentials')
        .addItem('Mettre à jour les parses WCL', 'updateWclParses')
        .addItem('Afficher le format d\'export Gargul', 'showGargulExportFormat')
        .addItem('Nouveau palier', 'openNewTierDialog')
        .addItem('Importer les loots de raid (wowtbc.gg)', 'importRaidLoot')
        .addItem('Importer les BiS T1 (wowtbc.gg)', 'importForeverBis')
        .addItem('Mettre à jour les traitements des Awards', 'refreshAwardTreatments')
        .addItem('Vider tous les objets', 'clearAllItems')
        .addItem('Réinitialiser tout le classeur', 'openResetWorkbookDialog')
    )
    .addSubMenu(
      ui.createMenu('Données de test')
        .addItem('Remplir (aperçu du portail)', 'fillTestData')
        .addItem('Effacer', 'clearTestData')
    )
    .addToUi();
}
