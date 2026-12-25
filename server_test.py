import subprocess, time, json, base64, urllib.request, os, signal
cmd=["./llama.cpp-bin/llama-server","-m","models/VisionPsy2-490M-q4_k_m-imat.gguf",
 "--mmproj","models/mmproj-VisionPsy2-490M-q8.gguf","-c","2048","-ngl","0","-t","4","--jinja",
 "--image-min-tokens","64","--image-max-tokens","1024",
 "--chat-template-kwargs",'{"enable_thinking":false}',"--port","18080","--host","127.0.0.1"]
t0=time.time()
with open("server.log","wb") as log:
    p=subprocess.Popen(cmd,stdout=log,stderr=subprocess.STDOUT)
    try:
        ready=None
        while time.time()-t0<120:
            try:
                with urllib.request.urlopen("http://127.0.0.1:18080/health",timeout=2) as r:
                    if r.status==200: ready=time.time()-t0; break
            except Exception: time.sleep(0.5)
        print(f"server_ready_s={ready}")
        rss=open(f"/proc/{p.pid}/status").read()
        print([l for l in rss.splitlines() if l.startswith("VmRSS")])
        img=base64.b64encode(open("test-receipt.png","rb").read()).decode()
        body=json.dumps({"model":"visionpsy2","temperature":0,"max_tokens":128,
          "messages":[{"role":"user","content":[
            {"type":"text","text":"What is the total on this receipt? Answer with just the amount."},
            {"type":"image_url","image_url":{"url":f"data:image/png;base64,{img}"}}]}]}).encode()
        t1=time.time()
        req=urllib.request.Request("http://127.0.0.1:18080/v1/chat/completions",data=body,headers={"Content-Type":"application/json"})
        with urllib.request.urlopen(req,timeout=300) as r:
            resp=json.load(r)
        print(f"request_s={time.time()-t1:.1f}")
        print(json.dumps(resp.get("choices",[{}])[0].get("message",{}),indent=2))
        print("usage",resp.get("usage")); print("timings",resp.get("timings"))
        rss=open(f"/proc/{p.pid}/status").read()
        print([l for l in rss.splitlines() if l.startswith("VmRSS")])
    finally:
        p.send_signal(signal.SIGTERM)
        try: p.wait(timeout=10)
        except Exception: p.kill()
print("server stopped")
