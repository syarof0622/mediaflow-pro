import fs from 'fs';
import path from 'path';

let sql = fs.readFileSync('SQL-SETUP.sql', 'utf8');

// 1. Remove DROP TABLE/VIEW lines
sql = sql.replace(/^DROP (TABLE|VIEW) IF EXISTS.*CASCADE;$/gm, '');
sql = sql.replace(/^DROP (TABLE|VIEW) IF EXISTS.*;$/gm, '');

// 2. Add IF NOT EXISTS to CREATE TABLE
// It might already have it, so we do a negative lookahead
sql = sql.replace(/CREATE TABLE(?!\s+IF NOT EXISTS)/g, 'CREATE TABLE IF NOT EXISTS');

// 3. Add IF NOT EXISTS to CREATE INDEX
sql = sql.replace(/CREATE INDEX(?!\s+IF NOT EXISTS)/g, 'CREATE INDEX IF NOT EXISTS');

// 4. Safely recreate policies
// A policy usually looks like: CREATE POLICY "name" ON table_name FOR ...
// We can find them and insert DROP POLICY IF EXISTS right before.
sql = sql.replace(/CREATE POLICY\s+"([^"]+)"\s+ON\s+([a-zA-Z0-9_.]+)/g, (match, policyName, tableName) => {
    return `DROP POLICY IF EXISTS "${policyName}" ON ${tableName};\n${match}`;
});

// Same if policy uses single quotes, though usually double quotes are used for names in postgres
sql = sql.replace(/CREATE POLICY\s+'([^']+)'\s+ON\s+([a-zA-Z0-9_.]+)/g, (match, policyName, tableName) => {
    return `DROP POLICY IF EXISTS '${policyName}' ON ${tableName};\n${match}`;
});

// And if no quotes
sql = sql.replace(/CREATE POLICY\s+([a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_.]+)/g, (match, policyName, tableName) => {
    return `DROP POLICY IF EXISTS ${policyName} ON ${tableName};\n${match}`;
});


// 5. Safely recreate triggers
// A trigger usually looks like: CREATE TRIGGER trigger_name AFTER INSERT ON table_name
// Sometimes it's CREATE OR REPLACE TRIGGER, but postgres uses DROP TRIGGER
sql = sql.replace(/CREATE TRIGGER\s+([a-zA-Z0-9_]+)\s+(?:AFTER|BEFORE|INSTEAD OF)[^;]*?\bON\s+([a-zA-Z0-9_.]+)/gi, (match, triggerName, tableName) => {
    return `DROP TRIGGER IF EXISTS ${triggerName} ON ${tableName};\n${match}`;
});

// 6. Functions usually use CREATE OR REPLACE FUNCTION, let's verify
sql = sql.replace(/CREATE FUNCTION/g, 'CREATE OR REPLACE FUNCTION');

// Ensure the replace didn't do CREATE OR REPLACE OR REPLACE
sql = sql.replace(/CREATE OR REPLACE OR REPLACE FUNCTION/g, 'CREATE OR REPLACE FUNCTION');

// Write out the safe sql
fs.writeFileSync('SQL-SETUP-SAFE.sql', sql);
console.log('Safe SQL generated at SQL-SETUP-SAFE.sql');
