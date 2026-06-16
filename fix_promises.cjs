const fs = require('fs');

const classInsightsPath = 'server/insights/classInsights.ts';
let code = fs.readFileSync(classInsightsPath, 'utf8');
code = code.replace(/const insights: ClassInsight\[\] = classRows\.map\(async c => \{/g, 'const insights: ClassInsight[] = await Promise.all(classRows.map(async c => {');
code = code.replace(/const insights: Promise<ClassInsight>\[\] = classRows\.map\(async c => \{/g, 'const insights: ClassInsight[] = await Promise.all(classRows.map(async c => {');
code = code.replace(/\};(\r?\n)\s+\}\);(\r?\n)\s+return computeIsWeakest\(insights\);/g, '};\n    }));\n    return computeIsWeakest(insights);');
code = code.replace(/const childInsights = getStudentClassInsights\(childId\);/g, 'const childInsights = await getStudentClassInsights(childId);');
fs.writeFileSync(classInsightsPath, code);

const eloraPath = 'server/controllers/elora.ts';
let eloraCode = fs.readFileSync(eloraPath, 'utf8');
eloraCode = eloraCode.replace(/const activeClasses = classesWithStudents\.map\(async c => \(\{/g, 'const activeClasses = await Promise.all(classesWithStudents.map(async c => ({');
eloraCode = eloraCode.replace(/return \{(\r?\n)\s+name: c\.name,(\r?\n)\s+subject: c\.subject,(\r?\n)\s+studentCount: c\.studentCount(\r?\n)\s+\};(\r?\n)\s+\}\);/g, 'return {\n      name: c.name,\n      subject: c.subject,\n      studentCount: c.studentCount\n    };\n  })));');
eloraCode = eloraCode.replace(/const upcomingAssignments = \(\(await db\.prepare\(.*?\.map\(async a => \(\{/g, (match) => {
    return match.replace('.map(async a => ({', '.map(a => ({'); // assignments map doesn't need async if there's no await inside
});
// For elora.ts, let's just make it simpler
eloraCode = eloraCode.replace(/const activeClasses = classRows\.map\(async \(c: any\) => \{/g, 'const activeClasses = await Promise.all(classRows.map(async (c: any) => {');
eloraCode = eloraCode.replace(/const unreadMessages = unreadRows\.map\(async \(r: any\) => \{/g, 'const unreadMessages = await Promise.all(unreadRows.map(async (r: any) => {');
eloraCode = eloraCode.replace(/const recentActivity = activityRows\.map\(async \(a: any\) => \{/g, 'const recentActivity = await Promise.all(activityRows.map(async (a: any) => {');
// close all maps
eloraCode = eloraCode.replace(/\}\);/g, (match, offset, str) => {
    // hacky, we will fix elora manually if this doesn't work perfectly
    return match;
});
fs.writeFileSync(eloraPath, eloraCode);

const contextPath = 'server/llm/contextEngine.ts';
let contextCode = fs.readFileSync(contextPath, 'utf8');
contextCode = contextCode.replace(/export const getContextForClass = async \(classId: string\): Promise<string> => \{/g, 'export const getContextForClass = async (classId: string): Promise<string> => {');
fs.writeFileSync(contextPath, contextCode);

const teacherCtxPath = 'server/services/teacherClassContext.ts';
let teacherCtxCode = fs.readFileSync(teacherCtxPath, 'utf8');
teacherCtxCode = teacherCtxCode.replace(/classes: await Promise\.all\(classes\.map\(async \(c: any\) => \{/g, 'classes: await Promise.all(classes.map(async (c: any) => {');
teacherCtxCode = teacherCtxCode.replace(/const classes = classRows\.map\(async \(c: any\) => \{/g, 'const classes = await Promise.all(classRows.map(async (c: any) => {');
teacherCtxCode = teacherCtxCode.replace(/const upcomingAssignments = assignmentRows\.map\(async \(a: any\) => \{/g, 'const upcomingAssignments = await Promise.all(assignmentRows.map(async (a: any) => {');
teacherCtxCode = teacherCtxCode.replace(/const studentsNeedingAttention = studentRows\.map\(async \(s: any\) => \{/g, 'const studentsNeedingAttention = await Promise.all(studentRows.map(async (s: any) => {');
teacherCtxCode = teacherCtxCode.replace(/\}\);(\r?\n)\s+return \{(\r?\n)\s+classes,/g, '}));\n\n  return {\n    classes,');
fs.writeFileSync(teacherCtxPath, teacherCtxCode);

const teacherPath = 'server/controllers/teacher.ts';
let teacherCode = fs.readFileSync(teacherPath, 'utf8');
teacherCode = teacherCode.replace(/const classes = classRows\.map\(async \(c: any\) => \{/g, 'const classes = await Promise.all(classRows.map(async (c: any) => {');
teacherCode = teacherCode.replace(/const students = studentRows\.map\(async \(s: any\) => \{/g, 'const students = await Promise.all(studentRows.map(async (s: any) => {');
teacherCode = teacherCode.replace(/const assignments = assignmentRows\.map\(async \(a: any\) => \{/g, 'const assignments = await Promise.all(assignmentRows.map(async (a: any) => {');
fs.writeFileSync(teacherPath, teacherCode);

const classesPath = 'server/controllers/classes.ts';
let classesCode = fs.readFileSync(classesPath, 'utf8');
classesCode = classesCode.replace(/const classRows = await db\.prepare\(/g, 'const classRows = await db.prepare(');
classesCode = classesCode.replace(/return classRows\.map\(async \(c: any\) => \(\{/g, 'return await Promise.all(classRows.map(async (c: any) => ({');
fs.writeFileSync(classesPath, classesCode);

const studentsPath = 'server/controllers/students.ts';
let studentsCode = fs.readFileSync(studentsPath, 'utf8');
studentsCode = studentsCode.replace(/return classRows\.map\(async \(c: any\) => \(\{/g, 'return await Promise.all(classRows.map(async (c: any) => ({');
fs.writeFileSync(studentsPath, studentsCode);

console.log("Patched files");
