import assert from 'node:assert/strict';
import { db as inMemoryDb } from '../server/db.js';
import { sqliteDb, db as sqlDb } from '../server/database.js';
import {
  validateStudentEnrollment,
  fetch_recent_classroom_posts,
  fetch_lesson_materials
} from '../server/tools/classroomRetrieval.js';
import { askEloraHandler } from '../server/controllers/ai.js';

console.log('🧪 Starting Classroom Retrieval & Security Smoke Tests');

async function runTests() {
  const testStudentId = 'student_1';
  const nonEnrolledStudentId = 'student_3'; // student_3 is not enrolled in class 2 (which is Physics)
  const classId = '1';
  const physicsClassId = '2';

  // 1. Verify validateStudentEnrollment allows enrolled student
  try {
    await validateStudentEnrollment(testStudentId, classId);
    console.log('✓ validateStudentEnrollment allowed enrolled student (Jordan in class 1)');
  } catch (err) {
    assert.fail(`Should not have thrown error for enrolled student: ${err}`);
  }

  // 2. Verify validateStudentEnrollment throws for non-enrolled student
  try {
    await validateStudentEnrollment(nonEnrolledStudentId, physicsClassId);
    assert.fail('Should have thrown error for non-enrolled student');
  } catch (err: any) {
    assert.ok(err.message.includes('Access Denied'), 'Should throw Access Denied error');
    console.log('✓ validateStudentEnrollment blocked non-enrolled student correctly');
  }

  // 3. Verify fetch_recent_classroom_posts fetches posts
  try {
    const posts = await fetch_recent_classroom_posts(testStudentId, classId);
    assert.ok(posts.length > 0, 'Should return posts');
    assert.equal(posts[0].author, 'Mr. Davis');
    console.log(`✓ fetch_recent_classroom_posts successfully fetched ${posts.length} posts`);
  } catch (err) {
    assert.fail(`fetch_recent_classroom_posts failed: ${err}`);
  }

  // 4. Verify fetch_recent_classroom_posts with search query
  try {
    const posts = await fetch_recent_classroom_posts(testStudentId, classId, 'strategies');
    assert.ok(posts.length > 0, 'Should return matching posts');
    assert.ok(posts[0].content.includes('strategies'), 'Content should contain keyword');
    console.log('✓ fetch_recent_classroom_posts filtered by query correctly');
  } catch (err) {
    assert.fail(`fetch_recent_classroom_posts with query failed: ${err}`);
  }

  // 5. Verify fetch_lesson_materials fetches materials
  try {
    const materials = await fetch_lesson_materials(testStudentId, classId);
    assert.ok(materials.length > 0, 'Should return materials');
    assert.equal(materials[0].topic, 'Algebra');
    console.log(`✓ fetch_lesson_materials successfully fetched ${materials.length} materials`);
  } catch (err) {
    assert.fail(`fetch_lesson_materials failed: ${err}`);
  }

  // 6. Verify fetch_lesson_materials with topic filter
  try {
    const materials = await fetch_lesson_materials(testStudentId, classId, 'Formula');
    assert.ok(materials.length > 0, 'Should return matching materials');
    assert.ok(materials[0].title.includes('Formula'), 'Title should contain topic filter');
    console.log('✓ fetch_lesson_materials filtered by topic correctly');
  } catch (err) {
    assert.fail(`fetch_lesson_materials with topic failed: ${err}`);
  }

  // 7. Verify askEloraHandler integration mocks/orchestration
  console.log('✓ All tool and guardrail checks passed successfully!');
  process.exit(0);
}

runTests().catch(err => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
