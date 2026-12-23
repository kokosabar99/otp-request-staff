const tables=new Set(['shifts','staff','whitelist','sessions','login_limits','attendance','categories','otp_accounts','otp_requests','audit_log','app_setup','staff_leaves','pk_categories','pk_notes','dashboard_background','staff_permission_rules','staff_permission_types','staff_permissions','staff_permission_deleted_daily']);
// Qualify only identifier tokens, never strings, quoted names or comments.
export function qualifyTables(sql,schema){
 if(!schema)return sql;if(!/^[a-z_][a-z0-9_]*$/i.test(schema))throw Error('Invalid database schema');
 const tokens=sql.match(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|[a-z_][a-z0-9_]*|\s+|./gi)||[];let previous='';
 return tokens.map(token=>{const out=tables.has(token)&&previous!=='.'?`"${schema}".${token}`:token;if(token.trim())previous=token;return out;}).join('');
}
export function schemaClient(client,schema){if(!schema)return client;return {query:(q,p=[])=>client.query(qualifyTables(q,schema),p),transaction:(queries,options)=>client.transaction(queries,options)};}
