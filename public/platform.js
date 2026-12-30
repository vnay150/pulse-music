export const portable=false
export const asset=path=>path
export const session=await fetch('/api/session').then(response=>response.json())
