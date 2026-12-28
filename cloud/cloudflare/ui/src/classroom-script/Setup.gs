// The installer deploys this page with MYSELF access and USER_ACCESSING execution.
function doGet() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  let message = 'İlk Classroom aktarımı tamamlandı. Takip yaklaşık 5 dakikada bir devam edecek.';
  try {
    startClassroom_(true);
  } catch {
    message = 'Classroom kurulumu tamamlanamadı. Kadran’ın açık olduğunu kontrol edip bu sayfayı yenile. Sorun sürerse Apps Script’te Yürütmeler bölümüne bak.';
  }
  return HtmlService.createHtmlOutput('<!doctype html><html lang="tr"><meta charset="utf-8"><main><h1>Kadran Classroom</h1><p>' +
    message + '</p></main></html>').setTitle('Kadran Classroom');
}
