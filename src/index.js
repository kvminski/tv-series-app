import pool from './db.js';

try {
  const result = await pool.query('SELECT NOW() AS current_time');

  console.log('Connected to PostgreSQL!');
  console.log(result.rows[0]);
} catch (error) {
  console.error('Database connection failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}