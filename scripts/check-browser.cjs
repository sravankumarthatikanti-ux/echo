const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {mkdtemp,rm}=require('node:fs/promises');
const {spawn}=require('node:child_process');
const {once}=require('node:events');

async function main(){
  const dir=await mkdtemp(join(tmpdir(),'echo-browser-'));
  const server=spawn(process.execPath,['server/main.js'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',ECHO_DATA_DIR:dir,GEMINI_API_KEY:''},stdio:['ignore','pipe','inherit']});
  const [message]=await once(server.stdout,'data');
  const base=String(message).match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
    const page=await browser.newPage({viewport:{width:1440,height:1000}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const action=name=>page.locator('[data-action="'+name+'"]').first().click();
    const heading=text=>page.getByRole('heading',{name:text,exact:true}).first().waitFor();
    await page.goto(base);
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:join(process.env.ECHO_SCREENSHOTS||tmpdir(),'echo-landing.png')});
    await page.getByRole('button',{name:'Watch Live Demo'}).click();
    await heading('File the lost report');
    for(const expected of ['Record the finding','Inspect the candidate match','Test an unsupported claim','Hear the owner’s account','Answer the follow-up','Compare the two claims','Make the custody decision']){
      await action('advance');await heading(expected);
      if(expected==='Test an unsupported claim'){
        await action('comparetrait:1');
        assert.ok(await page.locator('#trait-lost').innerText());
        await page.screenshot({path:join(process.env.ECHO_SCREENSHOTS||tmpdir(),'echo-investigation.png')});
      }
    }
    await page.getByText('Additional evidence required',{exact:true}).waitFor();
    await page.getByText('Strong supporting evidence',{exact:true}).waitFor();
    await page.screenshot({path:join(process.env.ECHO_SCREENSHOTS||tmpdir(),'echo-review.png')});
    await action('advance');
    await page.getByRole('button',{name:'Review pickup approval'}).click();
    await page.getByRole('checkbox').check();
    await page.getByRole('button',{name:'Approve pickup',exact:true}).click();
    await heading('Collect the pickup credential');
    await action('advance');
    await heading('Validate the pickup');
    const code=await page.locator('.code').innerText();
    await action('advance');
    await page.getByLabel('Pickup credential',{exact:true}).fill(code);
    await page.getByRole('button',{name:'Validate and close case'}).click();
    await heading('Recovery complete');
    const download=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download certificate'}).click();
    assert.match((await download).suggestedFilename(),/certificate\.txt$/);
    await action('reset');
    await page.getByRole('dialog').getByRole('button',{name:'Reset demo'}).click();
    await heading('File the lost report');
    await action('endguide');
    await page.getByRole('link',{name:'Report Item',exact:true}).click();
    await page.locator('input[name="image"]').setInputFiles('public/assets/sample.jpg');
    await page.getByAltText('Selected image preview').waitFor();
    await page.getByLabel('Object name',{exact:true}).fill('Canvas backpack');
    await page.getByLabel('Category',{exact:true}).fill('Bags');
    await page.getByLabel('Public description').fill('Green canvas backpack with a small front pocket.');
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await page.getByLabel('Colour',{exact:true}).fill('Green');
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await page.getByLabel('Personal marking').fill('An embroidered leaf inside');
    await page.locator('input[name="privatePhoto"]').setInputFiles('public/assets/found.jpg');
    await page.getByAltText('Selected image preview').waitFor();
    await page.getByRole('button',{name:'Submit report'}).click();
    await heading('Canvas backpack');
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Toggle menu'}).click();
    await page.getByRole('link',{name:'Investigations',exact:true}).click();
    await heading('Investigations');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(base+'/#home');
    await page.screenshot({path:join(process.env.ECHO_SCREENSHOTS||tmpdir(),'echo-mobile.png')});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('Browser passed: protocol, manual report, certificate, reset, mobile navigation and viewport.');
  } finally {
    if(browser)await browser.close();
    const exit=once(server,'exit');server.kill();await exit;
    await rm(dir,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
