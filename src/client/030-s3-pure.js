    // ══════════════════════════════════════════════════════════════════
    // [S3] 纯函数 —— stableJson / 内容指纹 / 「未保存」判定 / makeDraft
    // ══════════════════════════════════════════════════════════════════

    function stableJson(v){
      if(v===null || typeof v!=="object") return JSON.stringify(v===undefined? null : v);
      if(Array.isArray(v)) return "["+v.map(stableJson).join(",")+"]";
      var keys=Object.keys(v).filter(function(k){ return v[k]!==undefined; }).sort();
      return "{"+keys.map(function(k){ return JSON.stringify(k)+":"+stableJson(v[k]); }).join(",")+"}";
    }
    function draftFingerprint(draft){
      try{
        var copy=JSON.parse(JSON.stringify(draft||null));
        if(copy && copy.data && typeof copy.data==="object") delete copy.data.modification_date;
        return stableJson(copy);
      }catch(e){ return ""; }
    }
    function draftHasContent(draft){
      var d=draft&&draft.data; if(!d) return false;
      if(String(d.name||"").trim()||String(d.description||"").trim()||String(d.personality||"").trim()||String(d.first_mes||"").trim()) return true;
      var e=d.character_book&&d.character_book.entries;
      return !!(e&&e.length);
    }
    /**
     * 「当前草稿相对角色库里那张卡，有没有未保存的改动」。
     *
     * 基线有两个来源（0.25.4）：
     *   ① `savedFingerprint` —— 本次页面生命周期里「刚载入 / 刚保存」记下的指纹；
     *   ② `originFingerprint` —— 宿主 `cc_getDraft` 回传的「库卡内容指纹」（`libraryContentFingerprint`）。
     * 刷新页面 / 新开会话之后 ① 是空的，而草稿已经从宿主那份恢复了（还带着 originId）——
     * 以前只认 ①，于是任何一次切卡都判「未保存」，必弹确认框（用户反馈的 100% 复现）。
     * 现在优先用 ①，没有就用 ②（宿主的权威基线）。
     */
    function draftIsUnsaved(draft, currentLibraryId, savedFingerprint, originFingerprint){
      if(!draftHasContent(draft)) return false;
      if(!currentLibraryId) return true;
      var base = (savedFingerprint!==null && savedFingerprint!==undefined && String(savedFingerprint)!=="")
        ? String(savedFingerprint)
        : String(originFingerprint||"");
      // 两个基线都拿不到 = 这个页面还没跟宿主对齐（例如插件升级后只刷新了页面、宿主还是旧版本，
      // 或者宿主没回 originFingerprint）。此时**宁可放行**：宿主对覆盖型动作有备份，0.24.3 起
      // 模型写完也会自动落库 —— 而拿一个必然为空的基线去弹框，只会让用户每次切卡都被打扰。
      if(!base) return false;
      return base !== draftFingerprint(draft);
    }
    function h(type,props){ var c=Array.prototype.slice.call(arguments,2); return React.createElement.apply(React,[type,props].concat(c)); }

    function nowSec(){ return Math.floor(Date.now()/1000); }
    function makeDraft(){
      return {
        spec:"chara_card_v3", spec_version:"3.0",
        data:{
          name:"", nickname:"", tags:[], creator:"", character_version:"0.1",
          description:"", personality:"", scenario:"",
          system_prompt:"", post_history_instructions:"",
          first_mes:"", alternate_greetings:[], group_only_greetings:[],
          mes_example:"", creator_notes:"", creator_notes_multilingual:{}, source:[], assets:[{type:"icon", uri:"ccdefault:", name:"main", ext:"png"}],
          creation_date: nowSec(), modification_date: nowSec(),
          character_book:{ name:"", description:"", scan_depth:4, token_budget:1200, recursive_scanning:false, extensions:{}, entries:[] }
        }
      };
    }

    // 问候语数组按「一条 = 一个 textarea」编辑，**不做任何「每行一条」序列化**：
    // 序列化会把元素内部的换行拆成多条（导入的多段问候语一编辑就损坏，且能通过校验静默导出），
    // 所以这里只提供纯数组访问器，读写都保持元素原文，不做 join/split。
    const GREETING_MAX=10;
    function setGreetingAt(arr, i, v){ var out=Array.isArray(arr)?arr.slice():[]; if(i>=0 && i<out.length) out[i]=String(v==null? "": v); return out; }
    function removeGreetingAt(arr, i){ var out=Array.isArray(arr)?arr.slice():[]; if(i>=0 && i<out.length) out.splice(i,1); return out; }
    function appendGreeting(arr){ var out=Array.isArray(arr)?arr.slice():[]; if(out.length>=GREETING_MAX) return out; out.push(""); return out; }

