// Build-time palette for salary_excel.py. No employee data or JS runtime ships in a payslip.
import { Workbook, SpreadsheetFile } from '@oai/artifact-tool';
const wb = Workbook.create({ defaultFont: 'Arial' });
const sheet = wb.worksheets.add('Цалин');
sheet.showGridLines = false;
const dark='#17364A', teal='#00685F', pale='#DDF4EF', snow='#EFF5F8', muted='#425D6A', white='#FFFFFF';
const money='#,##0"  "', hours='#,##0.00"  "';
const hair={style:'thin',color:'#D2DFE5'};
let i=0;
function style(name, {fill=white, color=dark, align='left', format='General', bold=false, size=10,
                      rule=false, underline='none', italic=false, wrap=true}={}) {
  const cell=sheet.getCell(i++,0);
  cell.values=[[name]];
  cell.format={fill, font:{name:'Arial',size,color,bold,underline,italic},
               horizontalAlignment:align,verticalAlignment:'center',wrapText:wrap};
  if(rule)cell.format.borders={bottom:rule===true?hair:rule};
  cell.setNumberFormat(format);
}
const heading={color:white,fill:dark,bold:true};
const highlight={color:teal,fill:pale,bold:true};
style('title',{bold:true,size:14,rule:{color:teal,style:'thin'}});
style('nav',{color:'#0066A0',bold:true,underline:'single',align:'center',rule:{color:teal,style:'thin'}});
style('name',{bold:true,size:12});
style('link',{color:'#005EA0',bold:true,underline:'single',rule:true});
style('status',{...highlight,align:'center'});
style('draft',{fill:'#FFF1D7',color:'#854700',bold:true,align:'center'});
style('note',{color:muted,italic:true});
style('band',heading);
style('accent',{...heading,fill:teal});
style('head',{...heading,align:'center'});
style('paleHead',{...highlight,align:'center'});
style('label',{fill:snow});
style('value',{rule:true});
style('center',{align:'center',rule:true});
style('date',{align:'center',format:'yyyy-mm-dd',rule:true,wrap:false});
style('time',{align:'center',format:'hh:mm',rule:true,wrap:false});
style('sign',{rule:{color:'#8096A2',style:'thin'}});
style('signLabel',{bold:true,rule:true});
style('total',highlight);
style('mark',{color:'#ABC1C5',align:'center'});
const num={align:'right',wrap:false};
style('money',{...num,format:money,rule:true});
style('hours',{...num,format:hours,rule:true});
style('totalMoney',{...highlight,...num,format:money});
style('totalHours',{...highlight,...num,format:hours});
style('net',{...heading,fill:teal,...num,format:money});
style('due',{...num,bold:true,format:money,fill:snow});
style('dueLabel',{bold:true,fill:snow});
sheet.getRange('A1:A'+i).format.columnWidth=24;
wb.recalculate();
await (await SpreadsheetFile.exportXlsx(wb)).save(process.argv[2]);
