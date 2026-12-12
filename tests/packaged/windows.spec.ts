import { test, expect, chromium, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import version from '../../app-version.json';

const versionedDirectory=resolve('artifacts',`${version.product}_${version.display}_Windows_x64`);
const directory=existsSync(versionedDirectory)?versionedDirectory:resolve('artifacts',version.product);
const executablePath=resolve(directory,`${version.product}.exe`);
let child: ChildProcess;
let browser: Browser;
let ui: Page;
let runtimeErrors: string[];
let mainEndpoint: string;
async function mainEvaluate(expression: string): Promise<unknown> {
  const socket=new WebSocket(mainEndpoint);
  try {
    return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Main inspector did not respond')),5000);
      socket.onopen=()=>socket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,includeCommandLineAPI:true,returnByValue:true}}));
      socket.onmessage=event=>{
        const message=JSON.parse(String(event.data));
        if(message.id!==1)return;
        clearTimeout(timer);
        if(message.error||message.result?.exceptionDetails)reject(new Error('Main evaluation failed'));
        else resolve(message.result?.result?.value);
      };
      socket.onerror=()=>{clearTimeout(timer);reject(new Error('Main inspector unavailable'));};
    });
  } finally { socket.close(); }
}
test.afterEach(async()=>{
  if(child&&child.exitCode===null&&mainEndpoint)await mainEvaluate("require('electron').BrowserWindow.getAllWindows().forEach(w=>w.close())").catch(()=>{});
  if(child&&child.exitCode===null){
    await Promise.race([once(child,'exit'),new Promise<void>(r=>setTimeout(r,5000))]);
    // Only the exact child created by this test; never enumerate/kill Electron apps.
    if(child.exitCode===null)child.kill();
  }
  await browser?.close().catch(()=>{});
  expect(runtimeErrors??[]).toEqual([]);
});
async function launchPackaged() {
  mainEndpoint = '';
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.ELECTRON_RENDERER_URL;delete env.NODE_OPTIONS;
  delete env.BROWSER_CORE_MASCOT_TOKEN;
  delete env.BROWSER_CORE_MASCOT_URL;
  delete env.BROWSER_CORE_SYNC_URL;
  // Connect to the real packaged renderer. No loader/test code is installed in
  // the distribution; the debug port is used only by this test invocation.
  child=spawn(executablePath,['--inspect=0','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1'],{cwd:directory,env,stdio:'pipe',windowsHide:true});
  const endpoint=await new Promise<string>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Packaged debugger endpoint not available')),15000);
    let buffer='';
    child.stderr!.on('data',(data:Buffer)=>{
      const text=data.toString();if(/UnhandledPromiseRejection|Uncaught Exception|FATAL:/.test(text))runtimeErrors.push(text);
      buffer=(buffer+text).slice(-8192);
      const match=/DevTools listening on (ws:\/\/127\.0\.0\.1:[^\s]+)/.exec(buffer);
      const node=/Debugger listening on (ws:\/\/127\.0\.0\.1:[^\s]+)/.exec(buffer);
      if(node)mainEndpoint=node[1]!;
      if(match&&mainEndpoint){clearTimeout(timer);resolve(match[1]!);}
    });
    child.once('error',()=>{clearTimeout(timer);reject(new Error('Packaged process could not start'));});
    child.once('exit',()=>{clearTimeout(timer);reject(new Error('Packaged process exited before endpoint'));});
  });
  browser=await chromium.connectOverCDP(endpoint);
  const context=browser.contexts()[0]!;
  ui=context.pages().find(p=>p.url()==='app://browser/index.html')??await context.waitForEvent('page');
}

async function closePackaged() {
  const exit = once(child, 'exit');
  await mainEvaluate("require('electron').BrowserWindow.getAllWindows()[0].close()");
  await exit;
  expect(child.exitCode).toBe(0);
  await browser.close();
}

async function openThemeSettings() {
  await ui.getByRole('button', { name: 'Tarayıcı menüsü', exact: true }).click();
  await ui.getByRole('button', { name: 'Ayarlar', exact: true }).click();
  return ui.getByRole('combobox', { name: 'Tema', exact: true });
}

test('live guest mascot answers with a source in the Windows package', async () => {
  test.skip(process.env.WIZUARD_LIVE_MASCOT !== '1', 'Explicit opt-in for a live Cloudflare request');
  runtimeErrors = [];
  await launchPackaged();
  await ui.getByRole('button', { name: 'Maskota sor' }).click();
  const popup = () => ui.context().pages().find(page => page.url().endsWith('/mascot.html'));
  await expect.poll(() => !!popup()).toBe(true);
  const chat = popup()!;
  await chat.getByRole('textbox', { name: 'Mesajın' }).fill('SHA-256 nedir?');
  const start = Date.now();
  await chat.getByRole('button', { name: 'Gönder' }).click();
  await expect(chat.locator('.mascot-chat-sources, .mascot-chat-error').first()).toBeVisible({ timeout: 32000 });
  await expect(chat.locator('.mascot-chat-error')).toHaveCount(0);
  await expect(chat.locator('.mascot-chat-message:not(.mascot-chat-user)').first()).toContainText(/256/);
  console.log('Guest reply with sources (ms)', Date.now() - start);
});

test('B38/B41: standalone Windows app launches and restores its own theme preference', async () => {
  expect(existsSync(executablePath)).toBe(true);
  expect(existsSync(resolve(directory,'node_modules'))).toBe(false);
  runtimeErrors = [];
  await launchPackaged();
  await expect(ui).toHaveTitle(version.product);
  await expect.poll(() => ui.evaluate(async () => {
    const logo = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const image = new Image();
    image.src = logo!.href;
    await image.decode();
    return image.naturalWidth;
  })).toBe(256);
  await expect(ui.getByText('Wizuard bağlı',{exact:true})).toBeVisible();
  await ui.getByRole('button',{name:'Bilgi paneli',exact:true}).click();
  await expect(ui.getByText(version.display,{exact:true})).toBeVisible();
  expect(ui.url()).toBe('app://browser/index.html');
  expect(await mainEvaluate("({packaged:require('electron').app.isPackaged,version:require('electron').app.getVersion(),name:require('electron').app.getName()})"))
    .toEqual({packaged:true,version:version.package,name:version.product});
  await expect(ui.getByLabel('Test kullanıcısı')).toHaveCount(0);
  await expect(ui.getByLabel('Geçmiş servisi denemesi')).toHaveCount(0);
  expect(await ui.evaluate(()=>window.browser.switchDevelopmentIdentity('test-b'))).toMatchObject({ok:false,errorCode:'POLICY_BLOCKED'});
  expect(await ui.evaluate(()=>window.browser.setDevelopmentHistoryMode('offline'))).toMatchObject({ok:false,errorCode:'POLICY_BLOCKED'});
  // Exercise persona styling with the packaged shell's live native-theme events.
  await ui.evaluate(() => { document.documentElement.dataset.character = 'cyber'; });
  const address = ui.getByRole('textbox', { name: 'Sayfa adresi' });
  const addressField = ui.locator('.address');
  await mainEvaluate("require('electron').nativeTheme.themeSource = 'dark'");
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'dark');
  await expect(ui.locator('header')).toHaveCSS('background-color', 'rgb(23, 26, 33)');
  await expect(ui.locator('.tabs-row')).toHaveCSS('background-image', 'none');
  await expect(ui.getByRole('tab').first()).toHaveCSS('color', 'rgb(242, 244, 251)');
  await address.fill('youtube.com');
  await expect(addressField).toHaveCSS('background-color', 'rgb(36, 40, 49)');
  await expect(address).toHaveCSS('color', 'rgb(242, 244, 251)');
  await mainEvaluate("require('electron').nativeTheme.themeSource = 'light'");
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'light');
  await expect(ui.locator('header')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(addressField).toHaveCSS('background-color', 'rgb(243, 245, 250)');
  await expect(address).toHaveCSS('color', 'rgb(36, 54, 88)');
  await expect(address).toHaveValue('youtube.com');
  await address.fill('');
  await ui.evaluate(() => { delete document.documentElement.dataset.character; });
  await mainEvaluate("require('electron').nativeTheme.themeSource = 'system'");
  await ui.getByRole('button',{name:'Test sayfasını aç',exact:true}).click();
  await expect(ui.getByTestId('page-status')).toHaveText('Hazır');
  await expect(ui.getByTestId('page-title')).toHaveText('Wizuard — Test Sayfası');
  const result=await ui.evaluate(()=>window.browser.getState());
  expect(result.ok&&result.data.developmentControls).toBe(false);
  expect(result.ok&&result.data.history.entries.length).toBe(0);
  // Review the production compact toolbar and the top of its optional panel.
  await ui.locator('#browser-info-panel').evaluate(element=>element.scrollTop=0);
  await ui.screenshot({path:'docs/evidence/p2-v1.0.14.0-packaged-shell.png'});
  const manifest=JSON.parse(readFileSync(resolve(directory,'PACKAGE_INFO.json'),'utf8').replace(/^\uFEFF/,''));
  expect(manifest.appVersion).toBe(version.display);expect(manifest.newDownloads).toBe(0);
  expect(manifest.productName).toBe(version.product);expect(manifest.executable).toBe(`${version.product}.exe`);
  expect(manifest.executableResourcesModified).toBe(true);
  const theme = await openThemeSettings();
  await expect(theme).toHaveValue('system');
  await expect(theme.locator('option')).toHaveText(['Sistem', 'Açık', 'Koyu']);
  await mainEvaluate("require('electron').nativeTheme.themeSource = 'dark'");
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'dark');
  await theme.selectOption('light');
  await expect(theme).toHaveValue('light');
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'light');
  expect(await mainEvaluate("require('electron').nativeTheme.shouldUseDarkColors")).toBe(true);
  await mainEvaluate("require('electron').nativeTheme.themeSource = 'light'");
  await theme.selectOption('dark');
  await expect(theme).toHaveValue('dark');
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'dark');
  expect(await mainEvaluate("require('electron').nativeTheme.shouldUseDarkColors")).toBe(false);
  await closePackaged();

  await launchPackaged();
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'dark');
  const restored = await openThemeSettings();
  await expect(restored).toHaveValue('dark');
  await mainEvaluate("require('electron').nativeTheme.themeSource = 'light'");
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'dark');
  expect(await ui.evaluate(() => window.browser.setThemePreference('invalid' as never)))
    .toMatchObject({ ok: false, errorCode: 'INVALID_INPUT' });
  await restored.selectOption('system');
  await expect(restored).toHaveValue('system');
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'light');
  await mainEvaluate("require('electron').nativeTheme.themeSource = 'dark'");
  await expect(ui.locator('.shell')).toHaveAttribute('data-theme', 'dark');
  await closePackaged();
});
