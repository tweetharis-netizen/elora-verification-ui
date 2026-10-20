# Database Migration Guide - Elora Backend Upgrade

## Schema Changes

The following schema migration must be applied to support device context features.

---

## **Migration: Add Device Context Fields to Users Table**

### **SQL (PostgreSQL / Supabase)**

```sql
-- Add new columns to users table for device context
ALTER TABLE users
ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'UTC',
ADD COLUMN IF NOT EXISTS device_type TEXT DEFAULT 'unknown',
ADD COLUMN IF NOT EXISTS country TEXT,
ADD COLUMN IF NOT EXISTS region TEXT,
ADD COLUMN IF NOT EXISTS locale TEXT DEFAULT 'en-US',
ADD COLUMN IF NOT EXISTS last_device_context_updated TIMESTAMP;

-- Create index on timezone for potential future queries
CREATE INDEX IF NOT EXISTS idx_users_timezone ON users(timezone);

-- Create index on device_type for analytics
CREATE INDEX IF NOT EXISTS idx_users_device_type ON users(device_type);
```

### **SQLite (Development Only)**

```sql
ALTER TABLE users
ADD COLUMN timezone TEXT DEFAULT 'UTC';

ALTER TABLE users
ADD COLUMN device_type TEXT DEFAULT 'unknown';

ALTER TABLE users
ADD COLUMN country TEXT;

ALTER TABLE users
ADD COLUMN region TEXT;

ALTER TABLE users
ADD COLUMN locale TEXT DEFAULT 'en-US';

ALTER TABLE users
ADD COLUMN last_device_context_updated TIMESTAMP;
```

---

## **Deployment Steps**

### **1. Pre-Deployment Backup**
```bash
# For Supabase
# Use Supabase dashboard → Database → Backups → Create backup

# For local SQLite
cp database.db database.db.backup
```

### **2. Apply Migration**

**Option A: Using Supabase Dashboard**
1. Navigate to SQL Editor
2. Copy-paste the PostgreSQL SQL above
3. Click "Run" to execute

**Option B: Using CLI (if available)**
```bash
# Using psql directly
psql $DATABASE_URL < migration.sql
```

**Option C: Using Prisma (if applicable)**
```bash
prisma migrate deploy
```

### **3. Verify Migration Success**
```sql
-- Check columns were added
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_name = 'users'
ORDER BY ordinal_position;

-- Should show:
-- timezone | text | 'UTC'::text
-- device_type | text | 'unknown'::text
-- country | text | NULL
-- region | text | NULL
-- locale | text | 'en-US'::text
-- last_device_context_updated | timestamp | NULL
```

### **4. Update Application**
Deploy the new backend code with the migration applied.

### **5. Post-Deployment Verification**
```bash
# Check device context is being captured
curl http://your-api/api/internal/mcp/status
# Should see healthy MCP connections

# Monitor logs for device context updates
# Should see logs like: "[Auth] Updated device context for user abc123"
```

---

## **Rollback Plan** (If Needed)

### **Immediate Rollback (No Data Loss)**
```sql
-- Remove new columns (everything is optional)
ALTER TABLE users
DROP COLUMN IF EXISTS timezone,
DROP COLUMN IF EXISTS device_type,
DROP COLUMN IF EXISTS country,
DROP COLUMN IF EXISTS region,
DROP COLUMN IF EXISTS locale,
DROP COLUMN IF EXISTS last_device_context_updated;

-- Remove indexes
DROP INDEX IF EXISTS idx_users_timezone;
DROP INDEX IF EXISTS idx_users_device_type;
```

Then redeploy previous backend version.

---

## **Data Migration**

### **Populating Existing Users (Optional)**

If you want to backfill existing users with timezone data:

```sql
-- Backfill with UTC as default (conservative approach)
UPDATE users
SET timezone = 'UTC',
    locale = 'en-US',
    device_type = 'unknown',
    last_device_context_updated = CURRENT_TIMESTAMP
WHERE timezone IS NULL;
```

### **Populating from Headers (Advanced)**

If you have IP geolocation data available:

```sql
-- Example: if you have an ip_locations table
UPDATE users u
SET country = il.country,
    region = il.region,
    timezone = COALESCE(il.timezone, 'UTC')
FROM ip_locations il
WHERE u.last_login_ip = il.ip_address
  AND u.country IS NULL;
```

---

## **Impact Analysis**

### **Storage Impact**
- Per new user record: ~50 bytes (strings are short)
- For 100K users: ~5 MB additional storage
- Indexes: ~2 MB additional storage
- **Total**: Negligible impact

### **Query Performance**
- ✅ No impact on existing queries
- ✅ New columns are nullable/default, so no slow writes
- ✅ Indexes on timezone/device_type for future analytics queries

### **Backward Compatibility**
- ✅ All new fields have defaults (NULL or 'UTC')
- ✅ Application code handles NULL gracefully
- ✅ No breaking changes to existing queries

---

## **Verification Queries**

### **Check Migration Status**
```sql
SELECT COUNT(*) as total_users,
       COUNT(CASE WHEN timezone IS NOT NULL AND timezone != 'UTC' THEN 1 END) as users_with_timezone,
       COUNT(CASE WHEN device_type IS NOT NULL AND device_type != 'unknown' THEN 1 END) as users_with_device_type
FROM users;
```

### **Monitor Device Context Updates**
```sql
-- See which users have been updated recently
SELECT id, email, role, timezone, device_type, last_device_context_updated
FROM users
WHERE last_device_context_updated > NOW() - INTERVAL '1 hour'
ORDER BY last_device_context_updated DESC
LIMIT 20;
```

### **Check Timezone Distribution** (Analytics)
```sql
SELECT timezone, COUNT(*) as user_count
FROM users
WHERE timezone != 'UTC'
GROUP BY timezone
ORDER BY user_count DESC;
```

---

## **Monitoring After Deployment**

### **Key Metrics to Watch**

1. **Device Context Capture Rate**
```sql
-- Should show increasing numbers as users log in
SELECT DATE_TRUNC('hour', last_device_context_updated) as hour,
       COUNT(*) as updates
FROM users
WHERE last_device_context_updated IS NOT NULL
GROUP BY DATE_TRUNC('hour', last_device_context_updated)
ORDER BY hour DESC
LIMIT 24;
```

2. **Device Type Distribution**
```sql
SELECT device_type, COUNT(*) as count
FROM users
GROUP BY device_type;

-- Expected: mix of mobile, desktop, tablet, unknown
```

3. **Timezone Coverage**
```sql
-- Should see diverse timezone coverage
SELECT timezone, COUNT(*) as count
FROM users
WHERE timezone != 'UTC'
GROUP BY timezone
LIMIT 20;
```

---

## **Troubleshooting**

### **Issue: Column already exists**
```
ERROR: column "timezone" of relation "users" already exists
```
**Solution**: The migration is idempotent with `IF NOT EXISTS`. Run again safely.

### **Issue: Foreign key constraint violation**
```
ERROR: referential integrity check failed
```
**Solution**: Ensure no dependent records. Check parent/child relationships.

### **Issue: Storage quota exceeded**
```
ERROR: disk quota exceeded
```
**Solution**: 
- Clear old backups
- Archive old log data
- Typically not an issue with this small migration (~7 MB)

### **Issue: Users still showing NULL timezone**
**Expected**: Initial users won't have timezone until they next log in.  
**Timeline**: Timezones populate as users authenticate (automatic).  
**Verification**: Check logs for "Updated device context" messages.

---

## **Maintenance**

### **Cleanup Old Data** (Optional - after ~3 months)
```sql
-- Remove device context for users inactive >1 year
UPDATE users
SET timezone = 'UTC',
    device_type = 'unknown',
    country = NULL,
    region = NULL
WHERE last_login > NOW() - INTERVAL '1 year'
  AND last_device_context_updated IS NOT NULL
  AND last_device_context_updated < NOW() - INTERVAL '3 months';
```

---

## **Deployment Checklist**

- [ ] Backup database before migration
- [ ] Review migration SQL for your specific DB type
- [ ] Execute migration in test/staging environment first
- [ ] Verify all columns added successfully
- [ ] Deploy new backend code
- [ ] Monitor logs for device context captures
- [ ] Verify `/api/internal/mcp/status` returns healthy
- [ ] Check device context in first 5-10 user logins
- [ ] Mark deployment complete in tracking system

---

**Migration Date**: August 15, 2026  
**Risk Level**: LOW (all changes additive, no data loss)  
**Rollback Time**: <5 minutes (if needed)
