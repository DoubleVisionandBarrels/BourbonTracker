const assert=require('node:assert/strict');
const {parseInventory}=require('./parser.js');
const screenshotFixture=`WL WELLER FULL PROOF
is available in these nearby stores.
1 Stores found within 60 miles
Plano North (Preston Village)
8700 Preston Rd Ste113
Plano, TX 75024
(214) 436-5518
23 miles
In Stock
Change Store`;
let data=parseInventory(screenshotFixture,50);
assert.equal(data.bottle,"WL WELLER FULL PROOF");
assert.equal(data.declaredCount,1);
assert.equal(data.known.length,1);
assert.equal(data.known[0].name,"Plano North (Preston Village)");
assert.equal(data.known[0].distance,23);
assert.equal(data.known[0].status,"In stock");
assert.equal(parseInventory(screenshotFixture,20).known.length,0);
data=parseInventory("Example Bottle\nis available in these nearby stores.\n2 Stores found within 60 miles\nStore A\n4 miles\nLow Stock\nChange Store\nStore B\n55 miles\nIn Stock\nChange Store",50);
assert.equal(data.known.length,1);
assert.equal(data.known[0].status,"Low stock");
assert.equal(data.stores.length,2);
assert.equal(data.missing,0);
data=parseInventory("0 Stores found within 60 miles",50);
assert.equal(data.zero,true);
assert.equal(data.known.length,0);
data=parseInventory("1 Stores found within 60 miles\nStore A\n3 miles\nNot in stock\nChange Store",50);
assert.equal(data.stores[0].status,"Out of stock");
assert.equal(data.known.length,0);
data=parseInventory("3 Stores found within 60 miles\nStore A\nIn Stock\nChange Store",50);
assert.equal(data.known.length,0);
assert.equal(data.missing,2);
assert.equal(data.stores[0].distance,null);
console.log("PASS: captured fixture, multi-store, distance filter, zero results, unavailable status, missing rows.");
