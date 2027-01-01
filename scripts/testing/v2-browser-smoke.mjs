import assert from "node:assert/strict";
import {chromium} from "playwright";
import {SignJWT} from "jose";
import {spawn} from "node:child_process";
import {scryptSync} from "node:crypto";
import {createConnection} from "mysql2/promise";
import {mkdir,writeFile} from "node:fs/promises";
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(process.env.SASKHANDY_V2_BROWSER_TEST,"1");
const db=new URL(process.env.DATABASE_URL??"");
assert.equal(db.hostname,"127.0.0.1");assert.equal(db.pathname,"/saskhandy_v2_integration_ci");
const origin="http://127.0.0.1:4179",secret="ci-only-session-key-not-for-production-2026";
const server=spawn(process.execPath,["dist/index.js"],{env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"production",GITHUB_ACTIONS:"true",SASKHANDY_V2_BROWSER_TEST:"1",DATABASE_URL:process.env.DATABASE_URL,PORT:"4179",APP_URL:origin,JWT_SECRET:secret,STRIPE_SECRET_KEY:"sk_test_ci_placeholder_do_not_use",SASKHANDY_V2_MATCHING:"1",SASKHANDY_V2_APPOINTMENTS:"1",SASKHANDY_V2_HOME:"1",SASKHANDY_V2_PRO:"1",SASKHANDY_V2_BOOKING:"1",SASKHANDY_V2_RESOLUTION:"1",SASKHANDY_V2_SERVICE_WORKFLOWS:"1",SASKHANDY_SMS_UPGRADE:"1"},stdio:"inherit"});
const output="artifacts/v2-browser";await mkdir(output,{recursive:true});
let browser;const report=[];
try{
 let ready=false;for(let i=0;i<60;i++){try{const response=await fetch(origin+"/book");if(response.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready,"Local test server not ready");
 const seoRoutes=["/snow-removal-saskatoon","/furniture-assembly-saskatoon","/property-maintenance-saskatoon","/house-cleaning-saskatoon","/handyman-jobs-saskatoon","/handyman-quote-builder","/blog/finding-handyman-customers-saskatoon","/blog/how-to-create-a-handyman-quote"];
 const sitemap=await (await fetch(origin+"/sitemap.xml")).text();
 for(const path of seoRoutes){const response=await fetch(origin+path);assert.equal(response.status,200);assert(!/noindex/i.test(response.headers.get("x-robots-tag")??""));const html=await response.text();assert(html.includes("https://saskhandy.com"+path),"canonical missing "+path);assert(html.includes("<h1"),"prerendered heading missing "+path);assert(sitemap.includes("https://saskhandy.com"+path),"sitemap missing "+path);}
 for(const path of ["/dashboard","/handyman/dashboard","/admin/sms","/quote/synthetic-token","/jobs/123","/open-jobs-saskatoon","/index.html"]){const response=await fetch(origin+path);assert.match(response.headers.get("x-robots-tag")??"",/noindex/i,"missing noindex "+path);}
 const invalid=await fetch(origin+"/handyman/jobs/NaN");assert.equal(invalid.status,404);assert.match(invalid.headers.get("x-robots-tag")??"",/noindex/i);
 const localHub=await (await fetch(origin+"/saskatoon-handyman-services")).text();for(const path of ["/deadbolt-and-door-lock-replacement-saskatoon","/wayfair-furniture-assembler-saskatoon","/fence-repair-and-gate-fix-saskatoon","/faucet-repair-and-installation-saskatoon","/blinds-and-curtain-rod-installation-saskatoon"])assert(localHub.includes(`href="${path}"`),"Local service hub link missing "+path);
 const redirect=await fetch(origin+"/professional-tv-mounting-saskatoon?utm_source=test",{redirect:"manual"});assert.equal(redirect.status,301);assert.equal(redirect.headers.get("location"),"/tv-mounting-saskatoon?utm_source=test");
 browser=await chromium.launch({headless:true});
 // Synthetic credentials only, in the isolated CI database verified above.
 const testEmail="ci-homeowner-draft@example.invalid", testPassword="CI-only-draft-test-2026";
 const salt="draft-test-ci-only";
 const conn=await createConnection(process.env.DATABASE_URL);
 let bookingQuoteJobId, bookingPaymentJobId;
 try {
   await conn.execute("UPDATE users SET email=?, passwordHash=? WHERE openId=?", [testEmail,salt+":"+scryptSync(testPassword,salt,64).toString("hex"),"ci-1"]);
   // Isolated CI fixtures only. Never invoke live payment or messaging providers.
   const [bookingUsers]=await conn.execute("SELECT id, openId FROM users WHERE openId IN ('ci-1','ci-2')");
   const owner=bookingUsers.find(u=>u.openId==="ci-1"), pro=bookingUsers.find(u=>u.openId==="ci-2");
   assert(owner&&pro,"Booking smoke test users missing");
   const insertJob=async(title,status)=>{
     const [result]=await conn.execute(
       "INSERT INTO jobs (homeownerId,title,description,category,location,budgetMin,budgetMax,status,expiresAt) VALUES (?,?,?,'Furniture Assembly','Saskatoon',100,200,?,DATE_ADD(NOW(),INTERVAL 7 DAY))",
       [owner.id,title,"CI-only test fixture for homeowner booking clarity",status]);
     return result.insertId;
   };
   bookingQuoteJobId=await insertJob("CI booking clarity - quote ready","open");
   bookingPaymentJobId=await insertJob("CI booking clarity - payment needed","awaiting_payment");
   await conn.execute("INSERT INTO bids (jobId,handymanId,bidAmount,message,availability,status) VALUES (?,?,150,'CI quote: confirm the scope and expected materials before selecting a professional. A longer message should be readable on a narrow phone.','This week','pending')",[bookingQuoteJobId,pro.id]);
   const [accepted]=await conn.execute("INSERT INTO bids (jobId,handymanId,bidAmount,message,availability,status) VALUES (?,?,150,'CI scope','This week','accepted')",[bookingPaymentJobId,pro.id]);
   await conn.execute("UPDATE jobs SET selectedHandymanId=?, selectedBidId=? WHERE id=?",[pro.id,accepted.insertId,bookingPaymentJobId]);
 } finally { await conn.end(); }
 // Read-only integrity checks on these two isolated fixtures: reviewing a
 // quote or opening the payment-needed page must not alter their booking state.
 const readBookingFixtureState=async()=>{
   const dbConn=await createConnection(process.env.DATABASE_URL);
   const ids=[bookingQuoteJobId,bookingPaymentJobId];
   try {
     const [jobs]=await dbConn.execute("SELECT id,status,selectedHandymanId,selectedBidId FROM jobs WHERE id IN (?,?) ORDER BY id",ids);
     const [bids]=await dbConn.execute("SELECT id,jobId,handymanId,bidAmount,message,availability,status FROM bids WHERE jobId IN (?,?) ORDER BY id",ids);
     const [payments]=await dbConn.execute("SELECT id,jobId,amount,platformFee,handymanPayout,status,stripePaymentIntentId FROM payments WHERE jobId IN (?,?) ORDER BY id",ids);
     return {jobs,bids,payments};
   } finally { await dbConn.end(); }
 };
 const bookingFixtureStateBefore=await readBookingFixtureState();
 assert.equal(bookingFixtureStateBefore.jobs.length,2);
 assert.equal(bookingFixtureStateBefore.bids.length,2);
 for (const [label,width,height] of [["mobile",390,844],["desktop",1440,900]]) {
   const context=await browser.newContext({viewport:{width,height}});
   try {
     await context.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
     const page=await context.newPage();
     await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
     const idea="Please mount a television in my living room this weekend.";
     await page.locator("#home-request").fill(idea);
     await page.getByRole("button",{name:"Find local help"}).click();
     await page.waitForURL("**/sign-up");
     await page.getByRole("link",{name:"Sign in",exact:true}).click();
     await page.waitForURL("**/sign-in");
     await page.getByPlaceholder("you@example.com").fill(testEmail);
     await page.getByPlaceholder("Enter your password").fill(testPassword);
     await page.getByRole("button",{name:"Sign in",exact:true}).click();
     await page.waitForURL("**/post-job",{timeout:20000});
     assert((await context.cookies(origin)).some(c=>c.name==="app_session_id" && c.httpOnly),"Authenticated browser session cookie missing");
     const field=page.locator("#roughIdea");
     await field.waitFor({state:"visible"});
     await page.waitForFunction(expected=>document.querySelector("#roughIdea")?.value===expected,idea);
     assert.equal(await field.inputValue(),idea,"Homepage description should survive actual sign-in");
     await page.reload();
     await field.waitFor({state:"visible"});
     await page.waitForFunction(expected=>document.querySelector("#roughIdea")?.value===expected,idea);
     assert.equal(await field.inputValue(),idea,"Description should survive job-form refresh");
     await page.screenshot({path:output+"/"+label+"-draft-after-sign-in.png",fullPage:true});
     console.log(label+" homepage request → sign-in → retained draft: PASS");
   } catch (e) {
     for (const [i,p] of context.pages().entries()) {
       await p.screenshot({path:output+"/"+label+"-draft-failure-"+i+".png",fullPage:true}).catch(()=>{});
       console.error("Draft test page:",new URL(p.url()).pathname);
     }
     throw e;

   } finally {await context.close();}
 }

 for(const [label,width,height] of [["mobile",390,844],["desktop",1440,900]]){
  for(const [role,user,paths] of [
   ["guest",null,[["/","What do you need help with?"],["/sign-in","password"],["/sign-up","Join SaskHandy"],["/book","Book local help"],["/snow-removal-saskatoon","Snow Removal in Saskatoon"],["/furniture-assembly-saskatoon","Furniture Assembly in Saskatoon"],["/property-maintenance-saskatoon","Property Maintenance in Saskatoon"],["/house-cleaning-saskatoon","House Cleaning Help in Saskatoon"],["/handyman-jobs-saskatoon","Find Handyman Work in Saskatoon"],["/handyman-quote-builder","Quick Quotes for Independent Handymen"],["/blog/how-to-create-a-handyman-quote","How to Create a Professional Handyman Quote"]]],
   ["homeowner","ci-1",[["/dashboard","Good"],["/post-job","Request help"],["/my-home","My Home"],["/book","Book local help"],["/support","How can we help?"]]],
   ["professional","ci-2",[["/handyman/dashboard","SaskHandy referrals"],["/handyman/browse","Jobs"],["/handyman/bids","My marketplace quotes"],["/handyman/profile","My Profile"]]],
   ["admin","ci-5",[["/admin","Admin Panel"],["/admin/sms","All conversations"]]]
  ]){
   const context=await browser.newContext({viewport:{width,height},reducedMotion:"reduce"});
   await context.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
   if(user){const token=await new SignJWT({openId:user,name:"CI user"}).setProtectedHeader({alg:"HS256",typ:"JWT"}).setExpirationTime("10m").sign(new TextEncoder().encode(secret));await context.addCookies([{name:"app_session_id",value:token,url:origin,httpOnly:true,sameSite:"Lax"}]);}
   const page=await context.newPage();
   let errors=[];page.on("pageerror",e=>errors.push(e.message));
   for(const [path,marker] of paths){
    errors=[];const key=label+"-"+role+"-"+(path==="/"?"home":path.slice(1).replaceAll("/","-"));let status,problem=null,overflow=0;
    try{const response=await page.goto(origin+path,{waitUntil:"domcontentloaded",timeout:20000});status=response?.status();assert.equal(status,200);await page.getByText(marker,{exact:false}).filter({visible:true}).first().waitFor({state:"visible",timeout:15000});await page.waitForTimeout(300);assert.equal(new URL(page.url()).pathname,path,"unexpected redirect");overflow=await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth));if(errors.length)throw Error(errors.join("; "));}catch(e){problem=String(e);}
    await page.screenshot({path:output+"/"+key+".png",fullPage:true,timeout:15000}).catch(()=>{});
    report.push({viewport:label,role,path,status,overflow,problem});
   }
   if(role==="homeowner"){
    await page.goto(origin+"/dashboard",{waitUntil:"domcontentloaded"});
    const paymentCard=page.getByRole("link").filter({hasText:"CI booking clarity - payment needed"});
    await paymentCard.getByText("Continue to Payment",{exact:true}).waitFor({state:"visible",timeout:15000});
    await paymentCard.click();
    await page.waitForURL("**/jobs/"+bookingPaymentJobId);
    await page.getByText("One last step: secure your booking",{exact:true}).waitFor({state:"visible",timeout:15000});
    await page.getByRole("button",{name:"Continue to Payment",exact:true}).first().waitFor({state:"visible"});
    await page.screenshot({path:output+"/"+label+"-booking-payment-needed.png",fullPage:true});
    // Reviewing a quote must not charge a card or accept a quote.
    await page.goto(origin+"/jobs/"+bookingQuoteJobId,{waitUntil:"domcontentloaded"});
    const quoteCard=page.getByTestId("marketplace-quote-card-content").first();
    await quoteCard.waitFor({state:"visible",timeout:15000});
    const quoteMessage=quoteCard.getByTestId("marketplace-quote-message");
    const reviewButton=quoteCard.getByRole("button",{name:"Review quote",exact:true});
    await quoteMessage.waitFor({state:"visible"});
    const cardBox=await quoteCard.boundingBox(), messageBox=await quoteMessage.boundingBox(), actionBox=await reviewButton.boundingBox();
    assert(cardBox&&messageBox&&actionBox,"Quote card geometry unavailable");
    assert(messageBox.width>=cardBox.width*.90,"Quote details are squeezed into a narrow column");
    assert(actionBox.y>=messageBox.y+messageBox.height,"Review quote must appear below the quote details");
    if(label==="mobile")assert(actionBox.width>=cardBox.width*.90,"Mobile quote action must be full width");
    assert((await quoteCard.getByText(/^ID name matched$/i).count())<=1,"Duplicate identity badge");
    assert((await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)))<=4,"Quote card overflow");
    await page.screenshot({path:output+"/"+label+"-marketplace-quote-card.png",fullPage:true});
    await reviewButton.click({timeout:15000});
    await page.getByRole("button",{name:"Choose Handyman & Continue to Payment",exact:true}).waitFor({state:"visible",timeout:15000});
    await page.getByText("Choosing accepts this quote and opens payment. You are not charged until you confirm payment.",{exact:true}).waitFor({state:"visible"});
    assert((await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)))<=4,"Booking quote drawer overflow");
    await page.screenshot({path:output+"/"+label+"-booking-quote-ready.png",fullPage:true});
    assert.deepEqual(await readBookingFixtureState(),bookingFixtureStateBefore,"Viewing existing quotes or payment guidance changed a booking, bid, or payment");
    console.log(label+" quote review, unpaid booking guidance, and unchanged quote records: PASS");
   }
   if(role==="professional"){
    await page.goto(origin+"/handyman/dashboard",{waitUntil:"domcontentloaded"});
    const form=page.locator("section").filter({has:page.getByRole("heading",{name:"Instant booking availability",exact:true})});
    await form.waitFor({state:"visible",timeout:15000});
    await form.getByRole("button",{name:/Remove /}).first().click();
    const dateAt=days=>new Date(Date.now()+days*86400000-6*3600000).toISOString().slice(0,10);
    const day1=dateAt(label==="mobile"?40:43),day2=dateAt(label==="mobile"?41:44);
    for(const day of [day1,day2]){await form.getByLabel("Add a date").fill(day);await form.getByRole("button",{name:"Add date",exact:true}).click();}
    await form.getByLabel("What's included",{exact:false}).fill("CI browser multi-day furniture assembly");
    await form.getByLabel("Price per appointment",{exact:false}).fill("92");
    await form.getByLabel("Available from").fill("09:00");
    await form.getByLabel("Available until").fill("11:30");
    await form.getByLabel("Break between appointments").selectOption("30");
    await form.getByText("4 appointments across 2 days",{exact:false}).waitFor();
    await form.getByText("Preview all times").click();
    assert(await form.locator("input[type=date],input[type=time]").evaluateAll(inputs=>inputs.every(input=>{const box=input.getBoundingClientRect(),parent=input.parentElement.getBoundingClientRect();return box.left>=parent.left-1&&box.right<=parent.right+1;})),"Date/time control overflow");
    assert((await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)))<=4,"Availability form page overflow");
    await page.screenshot({path:output+"/"+label+"-multi-day-availability.png",fullPage:true});
    await form.getByRole("button",{name:"Publish 4 appointments",exact:true}).click();
    await page.getByText("4 appointments published.",{exact:true}).waitFor({timeout:15000});
    await form.getByText("2 available",{exact:false}).first().waitFor();
    await form.getByRole("button",{name:"Weekly schedule"}).click();
    await form.getByLabel("First date").fill(day1);
    await form.getByLabel("Last date").fill(day2);
    await form.getByRole("button",{name:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][new Date(day1+"T12:00:00Z").getUTCDay()],exact:true}).click();
    await form.getByText("2 appointments across 1 day",{exact:false}).waitFor();
    console.log(label+" multi-date publishing, weekly preview and native input bounds: PASS");
   }
   if(role==="admin"){
    await page.goto(origin+"/admin",{waitUntil:"domcontentloaded"});
    await page.getByRole("heading",{name:"Needs attention",exact:true}).waitFor({timeout:15000});
    assert.equal(await page.locator(".admin-responsive-table").count(),0,"Admin overview must not mount directories");
    const openWorkspace=async(view,labelText)=>{
      if(width<1024)await page.getByLabel("Admin Panel · Switch workspace").selectOption(view);
      else await page.getByRole("navigation",{name:"Admin workspaces"}).getByRole("link",{name:labelText,exact:true}).click();
      await page.getByRole("heading",{name:labelText,exact:true}).first().waitFor({timeout:15000});
    };
    await page.screenshot({path:output+"/"+label+"-admin-overview.png",fullPage:true});
    await openWorkspace("users","Users");
    const userSearch=page.getByRole("textbox",{name:"Search users by name, email, phone or ID"});
    await userSearch.fill("no-such-ci-account-987654");
    await page.getByText("No matching accounts.",{exact:true}).waitFor({timeout:15000});
    await userSearch.fill(testEmail);
    await page.locator(".admin-responsive-table").getByText(testEmail,{exact:true}).waitFor({timeout:15000});
    await page.waitForFunction(()=>document.querySelectorAll(".admin-responsive-table tbody tr").length===1);
    assert.equal(await page.locator(".admin-responsive-table tbody tr").count(),1,"User search must narrow the directory");
    assert(await page.locator(".admin-table-shell").evaluate(e=>e.scrollWidth<=e.clientWidth+4),"User directory should not require horizontal scrolling");
    await page.screenshot({path:output+"/"+label+"-admin-users-search.png",fullPage:true});
    await openWorkspace("jobs","Jobs");
    const jobSearch=page.getByRole("textbox",{name:"Search jobs by title, ID, homeowner or phone"});
    await jobSearch.fill("no-such-ci-job-987654");
    await page.getByText("No matching jobs found.",{exact:true}).waitFor({timeout:15000});
    await jobSearch.fill("CI booking clarity - quote ready");
    await page.getByText("CI booking clarity - quote ready",{exact:true}).waitFor({timeout:15000});
    await page.waitForFunction(()=>document.querySelectorAll(".admin-responsive-table tbody tr").length===1);
    assert.equal(await page.locator(".admin-responsive-table tbody tr").count(),1,"Job search must narrow the directory");
    assert(await page.locator(".admin-table-shell").evaluate(e=>e.scrollWidth<=e.clientWidth+4),"Job directory should not require horizontal scrolling");
    await page.getByRole("navigation",{name:"Jobs sections"}).getByRole("link",{name:"Expired jobs",exact:true}).click();
    await page.getByRole("heading",{name:/Expired Jobs/}).waitFor();
    await openWorkspace("referrals","Referrals");
    await page.getByText("Referral follow-up queue",{exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Send referral",exact:true}).count(),0,"Referral queue must not mount the create form");
    await page.getByRole("navigation",{name:"Referrals sections"}).getByRole("link",{name:"Create referral",exact:true}).click();
    await page.getByRole("button",{name:"Send referral",exact:true}).waitFor();
    await openWorkspace("verification","Verification");
    await page.getByRole("navigation",{name:"Verification sections"}).getByRole("link",{name:"Insurance",exact:true}).click();
    await page.getByRole("heading",{name:/Insurance Review/}).first().waitFor();
    await openWorkspace("finance","Payments & commission");
    await page.getByRole("heading",{name:/Payout Requests/}).first().waitFor();
    await openWorkspace("safety","Safety & disputes");
    await page.getByRole("navigation",{name:"Safety & disputes sections"}).getByRole("link",{name:"Disputes",exact:true}).click();
    await page.getByRole("heading",{name:/Open Disputes/}).waitFor();
    await openWorkspace("operations","Booking & matching");
    await page.getByRole("navigation",{name:"Booking & matching sections"}).getByRole("link",{name:"Matching",exact:true}).click();
    await page.getByRole("heading",{name:"Matching operations",exact:true}).waitFor();
    await openWorkspace("support","Support inbox");
    await page.getByRole("heading",{name:"Tickets",exact:true}).waitFor();
    assert((await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)))<=4,"Admin workspace page overflow");
    console.log(label+" admin navigation, searchable directories, focused queues and mobile table bounds: PASS");
   }
   await context.close();
  }
 }
 await writeFile(output+"/report.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 assert.equal(report.filter(r=>r.problem).length,0,"Browser smoke route/render failures");
 assert.equal(report.filter(r=>r.overflow>4).length,0,"Horizontal page overflow; inspect screenshots");
}finally{await browser?.close();server.kill("SIGTERM");}
