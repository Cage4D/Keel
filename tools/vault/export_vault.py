import asyncio, base64
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        pg=await b.new_page(); await pg.goto("http://localhost:8765/vault3d.html?solid=1&export=1")
        await pg.wait_for_function("window.__ready===true",timeout=60000)
        open("models/keel-vault.glb","wb").write(base64.b64decode(await pg.evaluate("window.__glb"))); await b.close()
asyncio.run(main())
