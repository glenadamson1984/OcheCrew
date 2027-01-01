// Read current membership before review stages the approval write. All three
// changes commit together, even if pool membership changed during review.
export async function approveAndList(tx,member,pool,review){
  const current=await tx.get(member)
  if(!current.exists())throw Error('Membership changed')
  const optedIn=(await tx.get(pool)).exists()
  await review(tx)
  tx.update(member,{listed:true})
  if(optedIn)tx.update(pool,{listed:true})
}

export function missingListings(members,ready,pool){
  const unlistedPool=new Set(pool.filter(row=>row.data().listed!==true).map(row=>row.id))
  return members.filter(row=>ready.has(row.id)&&(row.data().listed!==true||unlistedPool.has(row.id)))
}
