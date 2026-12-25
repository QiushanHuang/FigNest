/* Data-only, exact asset navigation. No credentials or write commands in links. */
(function(root){
  const api={
    parse(query){const values=new URLSearchParams(query);if([...values.keys()].some(k=>!['id','blob','revision'].includes(k))||['id','blob','revision'].some(k=>values.getAll(k).length!==1))throw Error('无效的精确资产链接');const id=values.get('id'),blob=values.get('blob'),revision=values.get('revision');if(!id||id.length>200||/[\x00-\x1f]/.test(id)||!/^([0-9a-f]{64})$/.test(blob)||!/^\d+$/.test(revision)||!Number.isSafeInteger(Number(revision)))throw Error('资产、图像版本或标注版本缺失');return{id,blob,revision:Number(revision)};},
    verify(target,observed){if(target.blob!==observed.blob||target.revision!==observed.revision)throw Error('选定图像或标注版本已变化，请返回 Workweft 检查更新');return true;}
  };
  if(typeof module!=='undefined')module.exports=api;else root.FigNestNavigation=api;
})(typeof window!=='undefined'?window:globalThis);
