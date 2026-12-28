// favicon.ico الحقيقي بهوية نظملي الرسمية — كان 404 مخزّنًا على CDN
// (فحص توسع 2026-12-28) لأن الأيقونات تُقدَّم من /api/icon/*.png ولا
// يوجد ملف في الجذر تطلبه المتصفحات والزواحف افتراضيًا.
// المحتوى ICO متعدد المقاسات (16/32/48) مبني من نفس PNGs الرسمية
// في /api/icon (N متدرج + نقطة كهرمانية)، مضمّن base64 لأن دفع
// الثنائيات عبر موصل GitHub غير متاح — نفس نمط /api/icon.
// force-static + s-maxage: يُولَّد وقت البناء ويُقدَّم من CDN.
export const dynamic = "force-static";

const FAVICON_ICO_BASE64 =
  "AAABAAMAEBAAAAEAIABdAgAANgAAACAgAAABACAAQgUAAJMCAAAwMAAAAQAgAAMIAADVBwAAiVBORw0KGgoAAAANSUhEUgAAABAA" +
  "AAAQCAIAAACQkWg2AAACJElEQVR42mVSu2sUYRCfx7e7t/eInPGiJCjGiCGgJFGChICgKAELe219FQmI+EdY+A+IhQQUK7EQSxFB" +
  "UREJiBZpfERioiCY5O42t7vfzFhk7wSFKWZgZn4Pfljtn4SZMZidwriCwqiMQqjc7ZkVUVlbef7mWfb+JYdnTsH5k8gRekR1/2yj" +
  "cuLjTl4KglI0PG5JQjA7hRliCqgOhUkdqaPiN3V86Ub9xf2hB7HPNIX46FnCuIIZoDkUVsE8hzQF9UTK5inNeCb6dK7vQw1Fc2JX" +
  "LTg4c+tb/vLh0avjo7+S9MrjxdXf2YUj++amDz16V597+6WFO0MzUyoYk7J42lutTuyunx7ec2liJG3JYLVybLBaKfd/bjciM1BG" +
  "cdTTR8KZBzVr537++MhAX63VETUzr7EZiNve7HlCqAyKhHhvcaUc8vWZg80tJUQEAun5Rn8RUNgUAWBxZfP26+VrJ/aPNWoAQEYo" +
  "DpW21RYIoMWBGdSC8NbTZQC4OD1kBmSEykUJFwgkDMIBMiLUwuDbWnr31Wq97BDBUZdSoUEIhUHJmdtMdG0z3WhLHEV3nv/8+D35" +
  "sZ5vtJSVoZeagZtPQIjUgVAALgDnc1JP5ikEF6CTnCQnKjIWOGinVNoBYqTshbwAKZEyG4uQeCQjUgZBtNCyDodhIxieJGHwxMps" +
  "rqtve+y6aRFBpbm0wNzMIWnzrgNEJRRCdf8lnFADy9Lm0kLr68M/te02mWAQ9sUAAAAASUVORK5CYIKJUE5HDQoaCgAAAA1JSERS" +
  "AAAAIAAAACAIAgAAAPwY7aMAAAUJSURBVHjanVZbb1RVFP7W2vuc6XSmAwUqtuVWaGotCQ8iPokpBhJNNGqMt0Sj/ABfTEx49VFM" +
  "TPpEYuRFX4z6ZEww0QRj+gCieIOEKlQuhVKgtB3aue69lg9nzpkzMyVWJycn5zbf2utb3/r2ovzAY2DCShWDGzC+ByNbKZ8DmISg" +
  "TEpQImU0b9OvouvGB6SkKyW5Ml0/O+lvXqWubqiasLAF5Rr2j+HwIewapCCE0H9Gb5yZw6zZvMM+tBfO++sXyQYmtH3YP4a3DsKB" +
  "Kh7S+DSGYGiMKPHD5nUjvAUMACV4Rs0RB8HIPpRX3LUpEw6P4fAhOJBTkGlFp7Wgk1LRd6/4LCmHEMBCQHVnB0f9zJQJX34Ouwap" +
  "4kGmM/21oNckfKXntzfWn7ldX3ejtiGEAAZeOehGkLUY2UpVaa3qWtEtsOizbxZ+OjbwGYDne84/fent2/VCoAIYrdWDgVGmfA4e" +
  "ncyQsgVbGEtsyVhwO3r0EMGB/GWAb9Q2bgvnRzNzFR+aBg7IdFsgtcBWYSxWnAhFC7fEhSDUJjO8VHYQLbvKx7O7n8n/OpC58+Py" +
  "8NnlHTlyoibGhF1VdioUkJl4cm9vJuNVLfEfc0sTp/7KB6EISFkE7x0c21rIkuJmec+Lkxu38ez393Yv+2wGHmKgFGHa1XhnURji" +
  "18d2FjIBAACvjuHk9J1zN4s5G6pCPV7aPbC9txtAzfmj3+04WRrqNfU2dBKKaU1XtXHLC9WaE617qXoBcOTxh2sODIIylBfKzok6" +
  "0fmS60Z9I5etog0dykkTpnQSk2aILJNhCg171WdH+se3P1AsewMmJcuNwzCpsheDRkunOFfipGidioRG9IAAJiLCkSdGIu1DGemf" +
  "MqXRpQnFsTe0okfnCJ3o1nJ1oVxTxfjOTU+NPLhU9hbN8FA01CHcZlYQ4tXRo5KAouVPL5SOnfqbCACOjA8HZFQab+MYEXqLS0ZL" +
  "T7HfzlKThHVd9qPTV2eLFVXs3bLuhd39iyVvOQlA1MF+EqY1KWnxgyRAxvBcsTYxeZkICrx7YCgfBE40qVBi1wkBCWYHerNQzQy8" +
  "YH0m/OTMjen5EhSjm3OvPdK/UHJxCZAYX6ePxamlfSZpi4RhhWWzWHIfnrxCBFW8c2BbfyHTzCBSiqzikml5NTev6AtKxRCH3q7w" +
  "i1/mzs0ugzC0KTvcl9VExxGlSu0VbTSacMrfmeJktVXpBlyu4oNvrxLgRTv6IFWGVLdyGzoaGiAIqUJURaEKKHlP67uCr3+/e/rv" +
  "IhPVvYoiOuLGpM5ubUePWpqESTkbMBMxIWtNnBmLp6PfzBAhMGQYTMgGMaXCnbuTTc0EcQ3AUKjQn7dWlnocgMvzlag2Iihk7A9T" +
  "xc/P3Hl0e94JDNPCslMfmUe6FeK69r3/VStLhNZUEDd9emnOIWATW2/crasonm28yVALeuM/pPHbtsRDZo0V2TI1pdGFAWZdKREs" +
  "pFneJCFSJjCnDUq4NUUmJcJ9pgIY1KssV6bJhBBQK3rkgEgap21nlVj1ksogje6Vqat69zzXz05qpUpkmzFaIq0+Lv7bRAOCUe+W" +
  "p780VrrgfDiyD3UHrwROJsb27aFt71vlHKErqTFhX/HC8dLMCZPZMOSvX0R5xQ6OctANr3TfUXcNc6oycw5KxQvH7136lG3OhD2D" +
  "ZAN3bcrPTCHImmwvmfB/MUNQg3q1euvnxXMTpZkTbHOA/gM93RJ7S8oOGgAAAABJRU5ErkJggolQTkcNChoKAAAADUlIRFIAAAAw" +
  "AAAAMAgCAAAA2GBu0AAAB8pJREFUeNq9WV2IXVcV/r61zzn3zs+dSTMzmZrYSUYzto22TdJ2EgwpphCKJeibIEIRJCj0QcQfUB98" +
  "KCotPijiS0WE5EGITyrVCGlCDP6BNLQ0tGkSMrdJJhknmsncmXvnnnP2Xj6c+3/O/SEJHvbDYc+es9Ze317f+va6HN06j+QRwUYI" +
  "AJ+cwd6dmJnm2AjEQEkl6oMgFFChomWGrcsaM81JtPzVqa6tuVuL8cV37OULamPmh+Bc4gVrDgmxXsXHpnFkHnPbYDxGDla7WELa" +
  "dtPpVtuZMyBoKD6t2sVi+LeT8cL7zA9DFYAJCtsgRLmKg7tw9AVMb0Y1ZuTgAAjbvAFU7tcbJQBaILawTh7aEjy+T21sP7xIzwdg" +
  "gvFHsF7FwV146XmEFtWYNKAk3qDTtvTwhgN5kwRJAALCyMI6f24PojAuvscgZ4JgC2a34OgLqFo4UEzyb22WmjOSmulck3mYqBRA" +
  "AFFqfYZK0EDBMPJ3PGGXiu72DQGAI/PwfFglpbGJNqTQODeomUEnUp3eoMMbLdvgTjxScYE0QE8+i2STyO/7HP2cCZ7dh8N7a0h1" +
  "mHlwSK27/O7c4qGRS1C5Fm7OwbXZgjC2pjDp7i572LsTxmMYgU0/2lFoic09IbXmgu9OnPrWxBmPNlTvlaXP/vz2oTFWXdtHAGWw" +
  "c14wM42o6e8DR2rN5g4MLXxv8lSo3l077MAfTP9xd/562eakdZMQRLGZnBGOjdBql5zifSIlitD5T+evO2qoxqOtOt+XeE/+xobz" +
  "BWgPOejlvYSL+yIlFKHUAgAkL07psmhJQEMBaMC84MNoSqgAYjWJ41erEz5UVdLb8FL7RtobQiqRq4RRB/sNe96w8Z2iFSkBo1j/" +
  "Ww1ZKy+l36x9/MWhp7449ZZajxIdv/3cX9fmClJ1KmkS97LqFFvrlEAqsds9ufkzjzzsFAICTF7OFZfP31wZ9j11TW/CWLePjxx5" +
  "9GFobW8O5lfFr526cvbpwtL59ZnfrewO4KDSmRyJQ31zSijlMDqwbcsPn9uD9uftpZWDvz4N13KKKRtRPDcx+srhx1tX/ujUle+f" +
  "nP/t6pA6N8YqQc3yBsoaKfXIKSgErEQudroRu9hpMkLrnpre9IVdMyuV2GMjJyDKOK4taPzLRmRHzcakWX9IKkh7gyYbS9+cquUL" +
  "6UnnUOA7Bx4by/nWopUCgM6VpFgn1hmrpktRqoPeGbesl7qZtkdI5/QTE6MvPbl9pRJ5DWnQzMSWR0GVDFJNjdZFXdivwaSph4QC" +
  "3/j03NRwPrLKdo3RsTZjt8iomzI4+6X2XAvSR8eHjj4ze7cSm/r2oEhHqDdSTS7tDxka/NT2/To/UhUv75+dGR+uRk4aG0tHCL2Q" +
  "YkuWDV6nWhxS/dMHS4n0daqTI8HL+2dLG9bU0rbTISroeiHVsC6D1Slp/bpTFfLY+Wv/uHZHa/7hK/Mzj04WKqEzyIIMbI5shTMA" +
  "ZCndWUMiMVcO7WtnLyVJ5VQLOe/rB2fXq05q8jSdZRlgpY1Kf6SSSpKysSnn/+Hdpbdu3BUSgFN8ae/W3VvH16tOUovTxJZVN0E0" +
  "IO+vKJDiIbEWr565Ust/1Zwn3zw0G0YqlDpMjQilYoPsIDUvOuwWSSRnqHPT1ulI3v/zxdtnLv9HSAWc4vOfmtq/Y1Npw2awVk/u" +
  "ZXst66/9sqiFVIrytdNXnUIIVRXy28/vsLH28qanFpWBb3fpc0pnMZbzz12588aFfydBUuDIE1OHH5uInUond7HjMHXNskHKGRWZ" +
  "51SVgZifnC5GVoWEIjD86sFtKV4nBjMk/ZCial35ZlUD51AIvH8VSyfOLyUkCWA0Z4x0S7Q+twbpf/NFdi1rEK5zGPbNz05fK4c2" +
  "qSTp85YRkqwsqzN1z0g2lGQm10HplCO+d2GxfOyft5IgZWuDAbOsG1L1IEObBagr11mHQs77xZnFlXIspGaVjrbYdGfjQbNMFU61" +
  "dWgL7arjkGeuLld/ee4midipU7QOdcjedoqNB4AMVEdfREjfiLD27pGtfRJrMZ73Xv/L0nIp8g2FSEZgKITvifYTpcm71w2pxmUo" +
  "8Wa5FL29WHJOhXQKIe+UY4/SyEFVBkaWV+Mfv3H9ywemrdMk0ayDIW/diXyKurbuWzYbT736+3akam2yDl3nHK1tu/kaiqBT+xEM" +
  "I00LQo8i7NeHVDK5l7HnRTF5MaBnOk5Vm6REfTJnMppa2kXCpq17dApKGqm2a01irPn1Tu3XUsPrWalI0p+KDm96103RtTXQ0HXc" +
  "eNhbk2er9OYG0NmsHUjhCGwo7tYixW/2FdIyqu99beA6xR7rnYoE0eqCxBffSfrRmUilcemp0u+9uwUFYCo3z4q9fMHdKDIYgsN9" +
  "InUf3S0VMxyvFss33hS1cfj3k3QEBA7/b6QSZBzI3OqlYy5aNbnNs+72TbWxP7eHYQStNfAHRirV208hxR4KxykUkpssXTpeWjgh" +
  "fsEEo1vpB/baBwhDf8eTFI9xXGuzD4TUvXaMnVKVZljMaOnS8bsXXxdvGFATFLYBoOfHxffsUtFs+ogpTFE8Os24UD+w3r6IyVPy" +
  "cam48u5PSwsnxBtKBAVbf57SjTL9nL/zmWDns2ZyO70hpk76ff8Kg4RvotWFyuLZ8uKbLloVvwCt/Tz1P2AxvBoQIsd0AAAAAElF" +
  "TkSuQmCC";

export function GET() {
  return new Response(Buffer.from(FAVICON_ICO_BASE64, "base64"), {
    headers: {
      "Content-Type": "image/x-icon",
      "Cache-Control":
        "public, max-age=604800, s-maxage=604800, stale-while-revalidate=86400",
    },
  });
}
