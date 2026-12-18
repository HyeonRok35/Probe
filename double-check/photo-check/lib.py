import hashlib, urllib.parse
LIB = [
 ("NVDA","NVIDIA_Headquarters.jpg","엔비디아 본사 건물","엔비디아 CEO 교체·실적 소식"),
 ("AMD","AMD_headquarter_20240318.jpg","AMD 본사 건물","AMD 주가 급락 소식"),
 ("MU","Micron_Engineering_Center_Boise_State.JPG","마이크론 이름이 붙은 공학 센터 건물","마이크론 주가·실적 소식"),
 ("DRAM","SK_hynix_H5TQ2G63FFR-PBC_20150616.jpg","SK하이닉스 D램 메모리 칩","SK하이닉스·HBM·D램 소식"),
 ("SAMSUNG","Samsung_headquarters.jpg","삼성 본사(삼성타운) 건물","삼성전자 소식"),
 ("TSMC","TSMC_fabs_in_Hsinchu_01.jpg","대만 신주의 TSMC 반도체 공장","TSMC 실적 소식"),
 ("FED","Marriner_S._Eccles_Federal_Reserve_Board_Building.jpg","미국 연준(Fed) 본부 건물","미국 금리·물가(CPI·PPI)·FOMC 소식"),
 ("MARKET","NYSE-floor.jpg","뉴욕증권거래소 거래장","미국 증시·밸류에이션·IPO 소식"),
 ("KOSPI","Yeouido2025.jpg","서울 여의도 금융가","코스피·국내 증시 소식"),
 ("EXPORT","Korea_busan_pusan_harbour_cargo_container_terminal.JPG","부산항 컨테이너 터미널","한국 반도체 수출 실적 소식"),
 ("POSTECH","GIFT_POSTECH_New_Building.jpg","포스텍(POSTECH) 캠퍼스 건물","POSTECH 반도체대학원 연구참여 모집 소식"),
 ("WAFER","Diffracted_Light_Spectrum_on_Patterned_Silicon_Wafer.jpg","패턴이 새겨진 실리콘 웨이퍼","반도체 교육·AI 반도체 일반 소식"),
 ("NAND","SanDisk_SDSA4AH-032G_-_NAND_flash_SDTNNMCHSM-016G-0654.jpg","SSD 기판 위의 낸드 플래시 칩","낸드·SSD 가격 소식"),
]
def urls(fn):
    h=hashlib.md5(fn.encode()).hexdigest(); q=urllib.parse.quote(fn)
    return (f"https://commons.wikimedia.org/wiki/File:{q}",
            f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/960px-{q}",
            f"https://upload.wikimedia.org/wikipedia/commons/{h[0]}/{h[:2]}/{q}")
