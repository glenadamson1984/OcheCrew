// Only the player's own private flags are readable. The rules check the pair.
export async function invitationAccess(read){
  try{
    const [admin,approved]=await Promise.all(['admins','approvals'].map(read))
    return admin?'admin':approved?'approved':'pending'
  }catch{return 'unknown'}
}

// Do not depend on client filtering alone. The query must exclude pending entries.
export function directoryFilters(where,county,admin=false){
  const filters=county==null?[]:[where('county','==',county)]
  if(!admin)filters.push(where('listed','==',true))
  return filters
}

export function directoryPeople(entries,admin=false){
  const people=new Map()
  for(const entry of entries){
    const data=entry.data()
    if(admin||data.listed===true)people.set(entry.id,data)
  }
  return people
}
