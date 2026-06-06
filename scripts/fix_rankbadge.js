const fs = require('fs');
let code = fs.readFileSync('src/components/student/RankBadge.tsx', 'utf8');

const styleMap = {
  'className="bronze-1-cls-1"': 'fill="#af2800" stroke="#6c1b0d" strokeWidth={8} strokeMiterlimit={10}',
  'className="bronze-1-cls-2"': 'stroke="#000" fill="none" strokeMiterlimit={10}',
  'className="bronze-1-cls-3"': 'stroke="#af2800" strokeWidth={15} fill="none" strokeMiterlimit={10}',
  'className="bronze-1-cls-4"': 'fill="none"',
  'className="bronze-1-cls-5"': 'fill="#ee6725"',
  'className="bronze-1-cls-6"': 'fill="#e25b2c"',
  'className="bronze-1-cls-7"': 'fill="#fc7420"',
  'className="bronze-1-cls-8"': 'fill="#f48d26"',
  'className="bronze-1-cls-9"': 'fill="#ffc32a"',
  'className="bronze-1-cls-10"': 'fill="#f47224"'
};

for (const [cls, style] of Object.entries(styleMap)) {
  code = code.split(cls).join(style);
}

// Remove the defs style block completely
code = code.replace(/<defs>\s*\{bronze1Styles\}\s*<\/defs>/g, '');
code = code.replace(/const bronze1Styles = [\s\S]*?\);\n/m, '');

fs.writeFileSync('src/components/student/RankBadge.tsx', code);
console.log('done');
