#!/bin/bash
# Runs against a LOCAL throw-away PostgreSQL with Supabase-like stubs (tests/stub.sql). Never touches a live project.
cd "$(dirname "$0")/.."; PASS=0; FAIL=0
pg_ctlcluster 16 main start 2>/dev/null; for i in 1 2 3 4 5 6 7 8; do su postgres -c "pg_isready -q" && break; sleep 1; done
DB=pptest
psqlq(){ su postgres -c "psql -q -tA -d $DB -c \"$1\"" 2>&1; }
t(){ # name, expected-regex, command-output
  if echo "$3" | grep -Eq "$2"; then PASS=$((PASS+1)); echo "PASS $1"; else FAIL=$((FAIL+1)); echo "FAIL $1 :: expected /$2/ got: $(echo "$3"|head -2|tr '\n' ' ')"; fi; }
as(){ u=$1; shift; psqlq "set role authenticated; set request.jwt.claim.sub='$u'; $*"; }
anon(){ psqlq "set role anon; $*"; }
reset(){ su postgres -c "psql -q -c 'drop database if exists $DB' -c 'create database $DB'" >/dev/null 2>&1; su postgres -c "psql -q -d $DB -f $PWD/tests/stub.sql" >/dev/null 2>&1; }
runf(){ su postgres -c "psql -q -d $DB -v ON_ERROR_STOP=1 -f $PWD/$1" 2>&1 | grep -i "error" ; }
O=aaaaaaaa-0000-0000-0000-000000000001; B=bbbbbbbb-0000-0000-0000-000000000002; C=cccccccc-0000-0000-0000-000000000003; D=dddddddd-0000-0000-0000-000000000004; U=eeeeeeee-0000-0000-0000-000000000005; X=ffffffff-0000-0000-0000-000000000006

echo "=== FRESH INSTALL ==="; reset
t "01 base runs" "^$" "$(runf sql/01-base-schema.sql)"; t "02 migration runs" "^$" "$(runf sql/02-security-migration.sql)"
t "02 migration idempotent (2nd run)" "^$" "$(runf sql/02-security-migration.sql)"
psqlq "insert into auth.users(id,email,email_confirmed_at) values ('$O','owner@x.com',now()),('$B','b@x.com',now()),('$C','c@x.com',now()),('$D','d@x.com',now()),('$X','x@x.com',now())" >/dev/null
psqlq "insert into auth.users(id,email,email_confirmed_at) values ('$U','unconf@x.com',null)" >/dev/null
t "ATTACK first-come owner claim -> no_owner" "no_owner" "$(as $X 'select public.request_admin()')"
t "no admin row created by the claim" "^0$" "$(psqlq 'select count(*) from public.admins')"
t "provision_owner unknown email fails" "No CONFIRMED" "$(psqlq "select private.provision_owner('nobody@x.com')")"
t "provision_owner unconfirmed email fails" "No CONFIRMED" "$(psqlq "select private.provision_owner('unconf@x.com')")"
t "provision_owner OK (SQL editor)" "owner set" "$(psqlq "select private.provision_owner('OWNER@x.com')")"
t "provision_owner again idempotent" "already the owner" "$(psqlq "select private.provision_owner('owner@x.com')")"
t "ATTACK provision_owner via API (authenticated)" "permission denied" "$(as $X "select private.provision_owner('x@x.com')")"
t "ATTACK provision_owner via API (anon)" "permission denied" "$(anon "select private.provision_owner('x@x.com')")"
t "ATTACK transfer_owner via API" "permission denied" "$(as $B "select private.transfer_owner('b@x.com')")"
t "ATTACK log_event via API" "permission denied" "$(as $B "select private.log_event('x','y')")"
t "unconfirmed user -> unconfirmed" "unconfirmed" "$(as $U 'select public.request_admin()')"
t "normal user -> pending" "pending" "$(as $B 'select public.request_admin()')"
t "non-owner approve -> denied" "denied" "$(as $B "select public.approve_admin('$B')")"
t "denial was logged" "denied_approve_admin" "$(psqlq "select kind from public.security_events")"
t "non-admin cannot read admin_requests of others" "^0$" "$(as $C 'select count(*) from public.admin_requests')"
t "owner sees waiting list" "^1$" "$(as $O 'select count(*) from public.admin_requests')"
t "ATTACK approve someone NOT on waiting list" "not_found" "$(as $O "select public.approve_admin('$D')")"
t "owner approves B" "ok" "$(as $O "select public.approve_admin('$B')")"
t "B (admin, not owner) cannot read waiting list" "^0$" "$(as $B 'select count(*) from public.admin_requests')"
t "B cannot read security log" "^0$" "$(as $B 'select count(*) from public.security_events')"
t "owner can read security log" "^[1-9]" "$(as $O 'select count(*) from public.security_events')"
t "B cannot remove owner" "denied" "$(as $B "select public.remove_admin('$O')")"
t "owner cannot remove self" "owner_protected" "$(as $O "select public.remove_admin('$O')")"
as $C "select public.request_admin()" >/dev/null; t "owner approves C (3rd seat)" "ok" "$(as $O "select public.approve_admin('$C')")"
t "ATTACK 4th admin via raw insert blocked" "Admin limit" "$(psqlq "insert into public.admins(user_id,email) values ('$D','d@x.com')")"
t "request when full -> full" "full" "$(as $D 'select public.request_admin()')"
t "signup closed at 3 admins" "Registration closed" "$(psqlq "insert into auth.users(id,email) values (gen_random_uuid(),'new@x.com')")"
t "ATTACK direct INSERT into admins as authenticated" "permission denied" "$(as $D "insert into public.admins(user_id,email,role) values ('$D','d@x.com','owner')")"
t "ATTACK UPDATE own role to owner" "permission denied" "$(as $B "update public.admins set role='owner' where user_id='$B'")"
t "ATTACK delete admins directly" "permission denied" "$(as $B "delete from public.admins")"
t "ATTACK write security_events directly" "permission denied" "$(as $O "insert into public.security_events(kind) values ('fake')")"
t "ATTACK delete security_events directly" "permission denied" "$(as $O "delete from public.security_events")"
t "owner removes B" "^ok$" "$(as $O "select public.remove_admin('$B')")"
t "signup reopens after removal" "^$" "$(psqlq "insert into auth.users(id,email) values (gen_random_uuid(),'again@x.com')")"
t "transfer_owner (recovery) works" "owner transferred" "$(psqlq "select private.transfer_owner('c@x.com')")"
t "old owner is now plain admin" "owner@x.com\|admin" "$(psqlq "select email, role from public.admins where email='owner@x.com'")"
t "exactly one owner" "^1$" "$(psqlq "select count(*) from public.admins where role='owner'")"
t "owner account deleted -> oldest admin promoted" "^1$" "$(psqlq "delete from auth.users where email='c@x.com'; select count(*) from public.admins where role='owner'")"
# re-add an owner for the rest of tests
psqlq "select private.transfer_owner('owner@x.com')" >/dev/null

echo "=== TABLE / RLS / PRIVILEGES ==="
psqlq "set role authenticated; select 1" >/dev/null
t "anon cannot read admins" "permission denied" "$(anon 'select * from public.admins')"
t "anon cannot read admin_requests" "permission denied" "$(anon 'select * from public.admin_requests')"
t "anon cannot read enquiries" "permission denied" "$(anon 'select * from public.enquiries')"
t "anon cannot read history" "permission denied" "$(anon 'select * from public.site_content_history')"
t "anon cannot read security_events" "permission denied" "$(anon 'select * from public.security_events')"
t "anon CAN read site content" "^site$" "$(anon 'select key from public.site_content')"
t "anon cannot update site content" "permission denied" "$(anon "update public.site_content set data='{}'")"
t "anon cannot insert site content" "permission denied" "$(anon "insert into public.site_content(key,data) values ('x','{}')")"
t "anon cannot call is_admin/request_admin" "permission denied" "$(anon 'select public.request_admin()')"
t "anon cannot touch private schema" "permission denied" "$(anon 'select * from private.gateway_secret')"
t "authenticated cannot touch private schema" "permission denied" "$(as $O 'select * from private.log_event2')"
t "non-admin cannot update site content (0 rows)" "^$" "$(as $D "update public.site_content set data='{\\\"a\\\":1}' returning key")"
t "ADMIN can update site content" "^site$" "$(as $O "update public.site_content set data='{\\\"a\\\":1}' returning key")"
t "history keeps previous versions (2 updates so far)" "^2$" "$(psqlq "update public.site_content set data='{}' ; select count(*) from public.site_content_history")"
t "ATTACK site_content key other than 'site'" "violates check constraint" "$(as $O "insert into public.site_content(key,data) values ('evil','{}')")"
t "ATTACK modify history as admin" "permission denied" "$(as $O "update public.site_content_history set data='{}'")"
t "ATTACK delete history as admin" "permission denied" "$(as $O "delete from public.site_content_history")"
t "ATTACK oversized/non-object JSON" "violates check constraint" "$(as $O "update public.site_content set data='[1]'")"
t "ATTACK trigger fn executed via API" "permission denied" "$(as $O 'select public.admins_guard()')"
psqlq "insert into public.enquiries(name,phone) values ('Real Person','+919876543210')" >/dev/null
t "non-admin sees 0 enquiries" "^0$" "$(as $D 'select count(*) from public.enquiries')"
t "admin sees enquiries" "^1$" "$(as $O 'select count(*) from public.enquiries')"
t "admin can change status" "^done$" "$(as $O "update public.enquiries set status='done' returning status")"
t "ATTACK admin edits visitor's name" "permission denied" "$(as $O "update public.enquiries set name='x'")"
t "ATTACK non-admin updates enquiry status" "^$" "$(as $D "update public.enquiries set status='spam' returning id")"
t "admin can delete enquiry" "DELETE|^$" "$(as $O "delete from public.enquiries")"

echo "=== STORAGE POLICIES ==="
sin(){ as $1 "insert into storage.objects(bucket_id,name) values ('site-images','$2')"; }
t "admin uploads valid name" "^$" "$(sin $O 1733650000000-my-photo.jpg)"
t "non-admin upload denied" "row-level security" "$(sin $D 1733650000001-a.jpg)"
t "ATTACK svg upload denied" "row-level security" "$(sin $O 1733650000002-a.svg)"
t "ATTACK html upload denied" "row-level security" "$(sin $O 1733650000003-a.html)"
t "ATTACK path traversal denied" "row-level security" "$(sin $O '../1733650000004-a.jpg')"
t "ATTACK subfolder denied" "row-level security" "$(sin $O 'x/1733650000005-a.jpg')"
t "ATTACK double extension denied" "row-level security" "$(sin $O '1733650000006-a.php.jpg.exe')"
t "ATTACK upper-case/space name denied" "row-level security" "$(sin $O '1733650000007-My Photo.jpg')"
t "ATTACK overwrite (update) denied" "^$|UPDATE 0" "$(as $O "update storage.objects set name='1733650000000-x.jpg' where name='1733650000000-my-photo.jpg' returning name")"
t "admin can delete image" "^$|DELETE" "$(as $O "delete from storage.objects where name='1733650000000-my-photo.jpg'")"
t "bucket limits set" "5242880" "$(psqlq "select file_size_limit from storage.buckets where id='site-images'")"
t "bucket rejects svg mime" "^t$" "$(psqlq "select not ('image/svg+xml' = any(allowed_mime_types)) from storage.buckets where id='site-images'")"

echo "=== ENQUIRY GATEWAY (04 then 05) ==="
t "04 runs" "^$" "$(runf sql/04-enquiry-gateway.sql)"; t "04 idempotent" "^$" "$(runf sql/04-enquiry-gateway.sql)"
SEC=$(printf 'S%.0s' $(seq 1 40))
t "short secret refused" "at least 32" "$(psqlq "select private.set_gateway_secret('short')")"
t "set secret" "hash only" "$(psqlq "select private.set_gateway_secret('$SEC')")"
t "ATTACK set secret via API" "permission denied" "$(anon "select private.set_gateway_secret('$SEC')")"
sub(){ anon "select public.submit_enquiry('$1','$2','$3','$4',null,'Deep Cleaning','Adoor','$5')"; }
t "wrong secret -> forbidden" "forbidden" "$(sub wrong 1.1.1.1 'Asha K' +919876543210 hi)"
t "valid enquiry -> ok" "^ok$" "$(sub $SEC 1.1.1.1 'Asha K' +919876543210 'need cleaning')"
t "duplicate -> duplicate" "duplicate" "$(sub $SEC 1.1.1.1 'Asha K' +919876543210 'need cleaning')"
t "bad phone -> invalid" "invalid" "$(sub $SEC 1.1.1.2 'Asha K' 12345 hi)"
t "html in name -> invalid" "invalid" "$(sub $SEC 1.1.1.2 '<b>x</b>' +919876543210 hi)"
t "2nd ok same IP" "^ok$" "$(sub $SEC 1.1.1.1 'Asha K' +919876543211 'second')"
t "3rd ok same IP" "^ok$" "$(sub $SEC 1.1.1.1 'Asha K' +919876543212 'third')"
t "4th same IP in 10 min -> rate_limited" "rate_limited" "$(sub $SEC 1.1.1.1 'Asha K' +919876543213 'fourth')"
t "other IP unaffected" "^ok$" "$(sub $SEC 2.2.2.2 'Ben T' +919876543299 'other visitor')"
t "spam stored as spam" "^ok$" "$(sub $SEC 3.3.3.3 'Spammer' +919876543288 'visit http://a.com and http://b.com')"
t "spam row flagged" "spam" "$(psqlq "select status from public.enquiries where name='Spammer'")"
t "rate-limit event logged" "enquiry_rate_limited" "$(psqlq "select kind from public.security_events")"
t "IP is stored hashed only" "^[0-9a-f]{64}$" "$(psqlq "select ip_hash from private.enquiry_meta limit 1")"
t "enquiry_meta unreadable by anon" "permission denied" "$(anon 'select * from private.enquiry_meta')"
t "before lockdown: direct anon insert still allowed" "^$" "$(anon "insert into public.enquiries(name,phone) values ('Direct','+919876500000')")"
t "05 lockdown runs" "^$" "$(runf sql/05-enquiry-lockdown.sql)"
t "after lockdown: direct anon insert BLOCKED" "permission denied" "$(anon "insert into public.enquiries(name,phone) values ('Direct','+919876500001')")"
t "after lockdown: authenticated direct insert BLOCKED" "permission denied" "$(as $D "insert into public.enquiries(name,phone) values ('Direct','+919876500002')")"
t "after lockdown: gateway still works" "^ok$" "$(sub $SEC 4.4.4.4 'Chitra' +919876543277 'still works')"
t "ATTACK gateway fn callable by authenticated" "permission denied" "$(as $D "select public.submit_enquiry('$SEC','1.1.1.1','Hack','+919876543210',null,null,null,null)")"

echo "=== UPGRADE FROM ORIGINAL v1 INSTALL ==="; reset
su postgres -c "psql -q -d $DB -f $PWD/tests/fixtures/original-v1-setup.sql" >/dev/null 2>&1
psqlq "insert into auth.users(id,email,email_confirmed_at) values ('$O','owner@x.com',now()),('$B','b@x.com',now())" >/dev/null
as $O "select public.request_admin()" >/dev/null; as $B "select public.request_admin()" >/dev/null
psqlq "insert into public.enquiries(name,phone,message) values ('Old Customer','9876543210','keep me')" >/dev/null
psqlq "update public.site_content set data='{\\\"hero\\\":{\\\"title\\\":\\\"KEEP\\\"}}'" >/dev/null
t "01 over v1 runs" "^$" "$(runf sql/01-base-schema.sql)"; t "02 over v1 runs" "^$" "$(runf sql/02-security-migration.sql)"
t "upgrade: existing admin became owner" "owner" "$(psqlq "select role from public.admins where email='owner@x.com'")"
t "upgrade: enquiry data preserved" "keep me" "$(psqlq "select message from public.enquiries")"
t "upgrade: site content preserved" "KEEP" "$(psqlq "select data from public.site_content")"
t "upgrade: pending request preserved" "b@x.com" "$(psqlq "select email from public.admin_requests")"
t "upgrade: owner can approve pending" "^ok$" "$(as $O "select public.approve_admin('$B')")"
echo; echo "DB TESTS: $PASS passed, $FAIL failed"
