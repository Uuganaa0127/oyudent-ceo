/* Encode a selected file in memory. The server independently checks size and format. */
(() => {
  'use strict';
  CEO.sheetFile = async file => {
    const t = (en, mn) => document.documentElement.lang === 'mn' ? mn : en;
    if (!file || !/\.(csv|tsv|xlsx)$/i.test(file.name)) {
      throw Error(t('Select a CSV, TSV or XLSX file.', 'CSV, TSV эсвэл XLSX файл сонгоно уу.'));
    }
    if (!file.size || file.size > 2 * 1024 * 1024) {
      throw Error(t('Choose a nonempty file up to 2 MB.', '2 МБ хүртэлх хоосон бус файл сонгоно уу.'));
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reader.onabort = () => reject(Error(t('Unable to read this file.', 'Файлыг уншиж чадсангүй.')));
      reader.onload = () => resolve({name: file.name, data: reader.result.split(',', 2)[1]});
      reader.readAsDataURL(file);
    });
  };
})();
