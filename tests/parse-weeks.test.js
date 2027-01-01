'use strict';

// parseWeeks 单元测试：从 app.js 中提取纯函数，不依赖浏览器环境
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const start = src.indexOf('function parseWeeks');
const end = src.indexOf('function normalize');
if (start < 0 || end < 0 || end <= start) {
  console.error('找不到 parseWeeks 函数，测试无法运行');
  process.exit(1);
}
const parseWeeks = new Function(src.slice(start, end) + '; return parseWeeks;')();

let failed = 0;
function check(name, actual, expected) {
  const got = [...actual].sort((a, b) => a - b).join(',');
  const want = [...expected].sort((a, b) => a - b).join(',');
  if (got === want) {
    console.log('PASS  ' + name);
  } else {
    failed++;
    console.log('FAIL  ' + name + ' -> got [' + got + '] want [' + want + ']');
  }
}

const range = (a, b, step = 1) => {
  const out = [];
  for (let i = a; i <= b; i += step) out.push(i);
  return out;
};

check('普通区间 1-16', parseWeeks('1-16', 20), range(1, 16));
check('枚举与区间 1-8,10-16', parseWeeks('1-8,10-16', 20), range(1, 8).concat(range(10, 16)));
check('单周 1-16单周', parseWeeks('1-16单周', 20), range(1, 15, 2));
check('双周 2-16双周', parseWeeks('2-16双周', 20), range(2, 16, 2));
// 后缀只作用于所在段：1-8 全周 + 10-16 单周
check('混写 1-8,10-16单周', parseWeeks('1-8,10-16单周', 20), range(1, 8).concat([11, 13, 15]));
check('分段都带单周 1-8单周,10-16单周', parseWeeks('1-8单周,10-16单周', 20), [1, 3, 5, 7, 11, 13, 15]);
check('后缀带空格 1-16 单周', parseWeeks('1-16 单周', 20), range(1, 15, 2));
check('简写 1-16单', parseWeeks('1-16单', 20), range(1, 15, 2));
check('英文 odd/even', parseWeeks('1-8odd, 2-8even', 20), [1, 3, 5, 7, 2, 4, 6, 8]);
check('单周单节 5单周', parseWeeks('5单周', 20), [5]);
check('单周单节 4单周（不存在）', parseWeeks('4单周', 20), []);
check('双周单节 4双周', parseWeeks('4双周', 20), [4]);
check('单个数字 3', parseWeeks('3', 20), [3]);
check('倒序区间 16-1', parseWeeks('16-1', 20), range(1, 16));
check('超出最大周裁剪 1-16 max=12', parseWeeks('1-16', 12), range(1, 12));
check('双周受最大周限制 1-16双周 max=9', parseWeeks('1-16双周', 9), [2, 4, 6, 8]);
check('0 与越界值被忽略 0-3', parseWeeks('0-3', 20), [1, 2, 3]);
check('非法文本返回空集 abc', parseWeeks('abc', 20), []);
check('空字符串返回空集', parseWeeks('', 20), []);
check('中文逗号 1-4，5单周', parseWeeks('1-4，5单周', 20), [1, 2, 3, 4, 5]);

if (failed) {
  console.error('\n' + failed + ' 项失败');
  process.exit(1);
}
console.log('\n全部通过');
