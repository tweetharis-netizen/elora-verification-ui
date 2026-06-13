import Database from 'better-sqlite3';
const db = new Database('./elora.db');
const users = db.prepare("SELECT id, name, email, role FROM users").all();
console.log('All Users:', users);
const classes = db.prepare("SELECT id, name, subject, teacher_id, join_code, access_code FROM classes").all();
console.log('All Classes:', classes);
db.close();
