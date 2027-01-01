-- ============================================================================
-- 0008 DEMO CLEANUP
-- Anonymous "Explore the demo" visitors each get an auth user and a seeded
-- demo workspace. Visitors who never convert to a real account are removed
-- after a retention period so demo data doesn't accumulate.
-- Called daily by the Growth OS cron (service role only).
-- ============================================================================

-- Removes every business record of one demo workspace, then the workspace itself.
create or replace function app.purge_demo_workspace(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.organizations where id = p_org and is_demo) then
    perform app.raise('GO403', 'Only demonstration workspaces can be purged');
  end if;
  -- Children first: several business foreign keys are ON DELETE RESTRICT to protect real ledgers.
  delete from public.ai_conversations where organization_id = p_org;
  delete from public.follow_up_tasks where organization_id = p_org;
  delete from public.payments where organization_id = p_org;
  delete from public.order_return_items where organization_id = p_org;
  delete from public.order_returns where organization_id = p_org;
  delete from public.inventory_movements where organization_id = p_org;
  delete from public.order_items where organization_id = p_org;
  delete from public.orders where organization_id = p_org;
  delete from public.product_variants where organization_id = p_org;
  delete from public.products where organization_id = p_org;
  delete from public.product_categories where organization_id = p_org;
  delete from public.customers where organization_id = p_org;
  delete from public.expenses where organization_id = p_org;
  delete from public.income_records where organization_id = p_org;
  delete from public.organizations where id = p_org;  -- cascades profile, categories, members, entitlements, logs
end $$;

-- Returns counts of what was removed: { anonymous_users, demo_workspaces }.
create or replace function public.cleanup_demo_workspaces(p_older_than interval default interval '7 days') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_users int;
  v_orgs int := 0;
  o record;
begin
  if p_older_than < interval '0' then perform app.raise('GO400', 'Retention must not be negative'); end if;

  -- 1. Anonymous visitors who never saved a real account (converting sets is_anonymous = false).
  with gone as (
    delete from auth.users u
    where u.is_anonymous and u.created_at < now() - p_older_than
    returning 1)
  select count(*) into v_users from gone;

  -- 2. Demo workspaces nobody can reach any more (their only member was a deleted visitor),
  --    plus demo workspaces of anonymous visitors past retention that survived step 1.
  for o in
    select org.id from public.organizations org
    where org.is_demo
      and not exists (select 1 from public.organization_members m where m.organization_id = org.id)
  loop
    perform app.purge_demo_workspace(o.id);
    v_orgs := v_orgs + 1;
  end loop;

  return jsonb_build_object('anonymous_users', v_users, 'demo_workspaces', v_orgs);
end $$;

revoke execute on function public.cleanup_demo_workspaces(interval) from public, anon, authenticated;
grant execute on function public.cleanup_demo_workspaces(interval) to service_role;
revoke execute on function app.purge_demo_workspace(uuid) from public, anon, authenticated;
grant execute on function app.purge_demo_workspace(uuid) to service_role;
