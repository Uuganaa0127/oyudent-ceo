// Build-time resource only. The app reads formatting from the blank sheet offline.
import {Workbook, SpreadsheetFile} from '@oai/artifact-tool';
const wb = Workbook.create({defaultFont:'Arial'});
const ws = wb.worksheets.add('Цалин');
ws.showGridLines=false;
const headers = ['AC-No','Name','Department','Date','Цаг','Өдөр','Тайлбар','ирсэн','явсан','ажилласан цаг',
  'Cуутгал цаг 30мин','1 цагийн цалин','Өдрийн нийт цалин','Сарын нийт цалин','Сарын нийт ажиллах өдөр',
  'Сарын авах цалин','Суутгал','Бусад суутгал','Сарын эцсээр бодогдох цалин'];
const widths = [12,21,19,15,17,10,28,10,10,14,15,16,18,18,14,19,17,16,22];
ws.getRange('A1:S1').values=[headers];
const sty=(ref,fill,color,bold=false,align='left',format='General')=>{
  const r=ws.getRange(ref);
  r.format={fill,font:{name:'Arial',size:10,bold,color},horizontalAlignment:align,
    verticalAlignment:'center',wrapText:true,borders:{preset:'all',color:'#B8CBCE',style:'thin'}};
  r.setNumberFormat(format);
};
widths.forEach((size,i)=>{ws.getCell(0,i).format.columnWidth=size});
const teal='#143E43', ink='#172F37', paper='#FFFFFF', light='#E7F4F1', money='#,##0.00';
sty('A1:S1',teal,paper,true,'center');
ws.getRange('A1:S1').format.rowHeight=48;
sty('A2:S2',paper,ink);
sty('D2',paper,ink,false,'center','yyyy-mm-dd');
sty('H2:I2',paper,ink,false,'center','hh:mm');
sty('J2:K2',paper,ink,false,'right','[h]:mm');
sty('L2:R2',paper,ink,false,'right',money);
sty('O2',paper,ink,false,'right','0');
sty('S2',light,teal,true,'right',money);
sty('A3:S3',light,teal,true);
sty('J3:K3',light,teal,true,'right','[h]:mm');
sty('M3:S3',light,teal,true,'right',money);
ws.getRange('A2:S3').format.rowHeight=24;
wb.recalculate();
await (await SpreadsheetFile.exportXlsx(wb)).save(process.argv[2]);
