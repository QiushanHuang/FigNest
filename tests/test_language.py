"""Language preference, safe confirmation and export metadata. Synthetic libraries only."""
import base64
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import library


class LanguageTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.store=library.Store(self.root/'database')

    def test_fresh_database_follows_system_and_preference_survives_reopening(self):
        self.assertEqual(self.store.state()['preferences']['language'],'system')
        self.store.set_preferences({'language':'en','sort':'size'})
        reopened=library.Store(self.store.root)
        self.assertEqual(reopened.preferences()['language'],'en')
        self.assertEqual(reopened.set_preferences({'theme':'dark'})['language'],'en')
        for wrong in ['','en-US','中文',0,True,{},None]:
            with self.assertRaises(ValueError):
                reopened.set_preferences({'language':wrong})
        self.assertEqual(reopened.state()['preferences']['language'],'en')

    def test_existing_chinese_store_is_not_rewritten_on_open(self):
        for legacy in (None,{'theme':'dark'}):
            with self.store.db() as c:
                if legacy is None:
                    c.execute("DELETE FROM meta WHERE key='preferences'")
                else:
                    c.execute("REPLACE INTO meta VALUES('preferences',?)",(json.dumps(legacy),))
            baseline=self.store.database.read_bytes()
            restored=library.Store(self.store.root)
            self.assertEqual(restored.state()['preferences']['language'],'zh-CN')
            self.assertEqual(restored.preferences()['language'],'zh-CN')
            self.assertEqual(restored.database.read_bytes(),baseline)
            self.assertEqual(restored.set_preferences({'sort':'kind'})['language'],'zh-CN')

    def test_confirmation_is_scoped_and_exact_in_both_languages(self):
        self.assertEqual(library.removal_phrase('image','en'),'Delete permanently')
        self.assertEqual(library.removal_phrase('trash','en'),'Empty Recovery')
        self.assertEqual(library.removal_phrase('image','zh-CN'),'永久删除')
        self.assertEqual(library.removal_phrase('trash','zh-CN'),'清空回收区')
        with self.assertRaises(ValueError):
            library.removal_phrase('trash','any')

    def test_export_metadata_distinguishes_user_values_from_the_app(self):
        self.store.set_preferences({'language':'en'})
        content=base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"/>').decode()
        lid=self.store.import_uploads('全部图库',[{'path':'收藏.svg','data':content}],options={'auto_export':False})['library_id']
        r=self.store.state()['images'][0]
        self.store.annotate(r['id'],{'note':'个人备注：不要翻译 <b>keep</b>'})
        opts={'group':'未分组','caption':'已收藏','fields':{'个人收藏':'原值','图库':'自定义'}}
        source=self.root/'source'
        source.mkdir()
        (source/'示例.svg').write_bytes(base64.b64decode(content))
        config=self.root/'cfg.json'
        config.write_text(json.dumps({'title':'仅收藏','roots':[{'path':str(source),'id':'root'}],
          'rules':[{'glob':'*.svg','set':opts}]}))
        self.store.import_directory(config=config,options={'auto_export':False})
        out=Path(self.store.export()['path']).read_text()
        payload=json.loads(out.split('<script type="application/json" id="catalog">')[1].split('</script>')[0])
        self.assertEqual(payload['language'],'en')
        self.assertIsNone(payload['i18n']['title'])
        auto,user=sorted(payload['images'],key=lambda x:x['id']!=r['id'])
        self.assertTrue(auto['i18n']['ungrouped'])
        self.assertTrue(auto['i18n']['browser_root'])
        self.assertEqual(auto['note'],'个人备注：不要翻译 <b>keep</b>')
        self.assertFalse(user['i18n']['ungrouped'])
        self.assertEqual(user['fields']['个人收藏'],'原值')
        self.assertEqual(user['fields']['图库'],'自定义')
        self.assertEqual(user['fields'][payload['i18n']['fields']['library']],'仅收藏')
        self.assertNotIn('<!-- FIGNEST_I18N -->',out)
        self.assertIn('FigNestI18n',out)
        one=Path(self.store.export(library_id=lid)['path']).read_text()
        self.assertEqual(json.loads(one.split('<script type="application/json" id="catalog">')[1].split('</script>')[0])['i18n']['title'],'全部图库')

    def test_language_in_cli_and_one_export_does_not_change_the_store(self):
        import subprocess
        root=Path(library.__file__).parent
        for tool in ['library.py','gallery.py']:
            for lang,marker in [('zh-CN','显示帮助并退出'),('en','show this help message')]:
                helptext=subprocess.check_output([sys.executable,str(root/tool),'--language',lang,'--help'],text=True)
                self.assertIn(marker,helptext)
        check=subprocess.run([sys.executable,str(root/'gallery.py'),'inspect','--language','zh-CN',
                '--input',str(self.root/'missing')],capture_output=True,text=True)
        self.assertNotEqual(check.returncode,0)
        self.assertIn('目录不存在',check.stderr)
        self.store.set_preferences({'language':'zh-CN'})
        out=json.loads(subprocess.check_output([sys.executable,library.__file__,'--data',str(self.store.root),
                                              '--language','en','export']))
        html=Path(out['path']).read_text()
        payload=json.loads(html.split('<script type="application/json" id="catalog">')[1].split('</script>')[0])
        self.assertEqual(payload['language'],'en')
        self.assertEqual(self.store.preferences()['language'],'zh-CN')

    def test_server_refuses_mismatched_language_target_or_outdated_confirmation(self):
        import http.client
        import threading
        import unittest.mock
        lid=self.store.import_uploads('Visible',[{'path':'note.txt','data':'YQ=='}],options={'auto_export':False})['library_id']
        self.store.delete('library',lid)
        server=library.make_server(self.store)
        worker=threading.Thread(target=server.serve_forever,daemon=True)
        worker.start()
        def request(path,body=None,token=True):
            c=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
            headers={'Origin':f'http://127.0.0.1:{server.server_port}','Content-Type':'application/json'}
            if token:headers['X-Viewer-Token']=server.token
            try:
                c.request('GET' if body is None else 'POST','/api/'+path,json.dumps(body) if body is not None else None,headers)
                response=c.getresponse()
                return response.status,json.loads(response.read())
            finally:c.close()
        try:
            self.assertEqual(request('language',token=False)[0],403)
            self.assertEqual(request('language'),(200,{'language':'system'}))
            self.assertEqual(request('preferences',{'language':'en'})[0],200)
            target={'kind':'library','id':lid,'trash_only':True}
            status,preview=request('purge/preview',target)
            self.assertEqual(status,200)
            params={**target,'language':'en','confirm':'Delete permanently','fingerprint':preview['fingerprint']}
            for change in [{'confirm':'永久删除'},{'confirm':'Empty Recovery'},{'language':'zh-CN'},
                           {'language':'bad'},{'confirm':'delete permanently'},{'fingerprint':'0'*64}]:
                self.assertEqual(request('purge',{**params,**change})[0],400)
            self.assertEqual(request('purge',params,token=False)[0],403)
            self.assertEqual(len(self.store.state()['trash']['libraries']),1)
            # Verify dispatch after the exact phrase without removing even the test store.
            with unittest.mock.patch.object(self.store,'purge',return_value={'ok':True}) as action:
                self.assertEqual(request('purge',params)[0],200)
                action.assert_called_once_with('library',lid,True,preview['fingerprint'])
        finally:
            server.shutdown()
            server.server_close()
            worker.join(5)
