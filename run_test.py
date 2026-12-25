import subprocess, time, os, sys, resource

cmd = [
    "./llama.cpp-bin/llama-mtmd-cli",
    "-m", "models/VisionPsy2-490M-q4_k_m-imat.gguf",
    "--mmproj", "models/mmproj-VisionPsy2-490M-q8.gguf",
    "--image", "test-receipt.png",
    "-p", "Read this receipt carefully. What is the shop name? List each item with its price. What is the total and the change (kembalian)?",
    "-n", "256", "-c", "2048", "--temp", "0", "--jinja", "-ngl", "0", "-t", "4",
    "--image-min-tokens", "64", "--image-max-tokens", "1024",
]
if len(sys.argv) > 1:
    cmd = sys.argv[1:]

start = time.time()
with open("run1.log", "wb") as log:
    p = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT)
    peak_rss = 0
    while p.poll() is None:
        try:
            with open(f"/proc/{p.pid}/status") as f:
                for line in f:
                    if line.startswith("VmRSS:"):
                        peak_rss = max(peak_rss, int(line.split()[1]))  # kB
        except FileNotFoundError:
            break
        if time.time() - start > 600:
            p.kill(); print("TIMEOUT 600s"); break
        time.sleep(0.2)
    rc = p.wait()
wall = time.time() - start
ru = resource.getrusage(resource.RUSAGE_CHILDREN)
print(f"exit={rc} wall={wall:.1f}s peak_rss_polled={peak_rss/1024:.0f}MiB child_maxrss={ru.ru_maxrss/1024:.0f}MiB")
