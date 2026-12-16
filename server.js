import tkinter as tk
from tkinter import ttk, messagebox

records = []

def add_record():
    try:
        product = int(product_var.get())
        stage = stage_var.get().strip()
        time = float(time_var.get())
        status = status_var.get()
        cause = cause_var.get().strip() if status == "불량" else "-"
        if not stage or time <= 0:
            raise ValueError
    except ValueError:
        messagebox.showwarning("입력 확인", "제품 번호, 공정, 작업시간을 올바르게 입력하세요.")
        return
    records.append({"제품": product, "공정": stage, "시간": time, "상태": status, "원인": cause})
    table.insert("", "end", values=(product, stage, f"{time:g}", status, cause))
    product_var.set(str(product + 1))
    stage_var.set("")
    time_var.set("")
    status_var.set("정상")
    cause_var.set("")
    update_count()

def delete_selected():
    selected = table.selection()
    if not selected:
        return
    for item in sorted(selected, key=lambda x: table.index(x), reverse=True):
        del records[table.index(item)]
        table.delete(item)
    update_count()

def clear_all():
    if records and not messagebox.askyesno("전체 삭제", "입력한 데이터를 모두 삭제할까요?"):
        return
    records.clear()
    for item in table.get_children():
        table.delete(item)
    update_count()
    result_text.set("데이터를 입력한 뒤 분석하기를 눌러주세요.")

def update_count():
    count_text.set(f"현재 {len(records)}개의 생산 기록")

def load_example():
    clear_all()
    examples = [
        (1, "1단계", 12, "정상", "-"),
        (2, "1단계", 13, "정상", "-"),
        (3, "1단계", 12, "불량", "조립"),
        (4, "2단계", 18, "정상", "-"),
        (5, "2단계", 25, "불량", "접착"),
        (6, "2단계", 22, "정상", "-"),
        (7, "3단계", 15, "정상", "-"),
        (8, "3단계", 17, "불량", "마감"),
    ]
    for p, s, t, st, c in examples:
        records.append({"제품": p, "공정": s, "시간": t, "상태": st, "원인": c})
        table.insert("", "end", values=(p, s, t, st, c))
    update_count()
    result_text.set("예시 데이터입니다. 실제 탐구에서는 직접 측정한 데이터로 교체하세요.")

def analyze():
    if not records:
        messagebox.showinfo("분석", "먼저 생산 데이터를 입력하세요.")
        return
    total = len(records)
    defects = sum(r["상태"] == "불량" for r in records)
    accepted = [r for r in records if r["상태"] == "정상"]
    all_avg = sum(r["시간"] for r in records) / total
    acc_avg = sum(r["시간"] for r in accepted) / len(accepted) if accepted else 0
    lines = [
        "전체 데이터를 이용한 분석",
        f"• 생산 기록: {total}개",
        f"• 불량 기록: {defects}개",
        f"• 불량률: {defects / total * 100:.1f}%",
        f"• 전체 평균 작업시간: {all_avg:.2f}초",
        "",
        "공정별 평균 작업시간"
    ]
    for stage in sorted(set(r["공정"] for r in records)):
        vals = [r["시간"] for r in records if r["공정"] == stage]
        lines.append(f"• {stage}: {sum(vals)/len(vals):.2f}초 ({len(vals)}개)")
    lines += [
        "",
        "정상 제품만 이용한 분석",
        f"• 정상 기록: {len(accepted)}개",
        f"• 정상 제품 평균 작업시간: {acc_avg:.2f}초" if accepted else "• 정상 제품 데이터가 없습니다.",
        "",
        "해석 포인트",
        "정상 제품만 보면 불량이 발생한 과정의 정보가 빠질 수 있습니다.",
        "따라서 생산 문제를 파악할 때는 결과뿐 아니라 공정 과정의 데이터도 함께 확인해야 합니다."
    ]
    result_text.set("\n".join(lines))

root = tk.Tk()
root.title("생산공정 데이터 분석")
root.geometry("920x700")
root.minsize(820, 600)
root.configure(bg="#f7f8fa")

style = ttk.Style()
style.theme_use("clam")
style.configure("TLabel", background="#f7f8fa", foreground="#20242a", font=("Malgun Gothic", 10))
style.configure("Title.TLabel", background="#f7f8fa", foreground="#171a1f", font=("Malgun Gothic", 20, "bold"))
style.configure("Sub.TLabel", background="#f7f8fa", foreground="#60666f", font=("Malgun Gothic", 10))
style.configure("TButton", font=("Malgun Gothic", 10), padding=(12, 7))
style.configure("Treeview", font=("Malgun Gothic", 10), rowheight=30)
style.configure("Treeview.Heading", font=("Malgun Gothic", 10, "bold"))
style.configure("TLabelframe", background="#f7f8fa")
style.configure("TLabelframe.Label", background="#f7f8fa", foreground="#20242a", font=("Malgun Gothic", 10, "bold"))

header = ttk.Frame(root, padding=(28, 24, 28, 8))
header.pack(fill="x")
ttk.Label(header, text="생산공정 데이터 분석", style="Title.TLabel").pack(anchor="w")
ttk.Label(header, text="데이터의 선택에 따라 생산 문제의 해석이 달라질 수 있는지 확인합니다.", style="Sub.TLabel").pack(anchor="w", pady=(5, 0))

input_frame = ttk.LabelFrame(root, text="  생산 데이터 입력  ", padding=16)
input_frame.pack(fill="x", padx=28, pady=10)

product_var, stage_var, time_var = tk.StringVar(value="1"), tk.StringVar(), tk.StringVar()
status_var, cause_var = tk.StringVar(value="정상"), tk.StringVar()
count_text = tk.StringVar(value="현재 0개의 생산 기록")
result_text = tk.StringVar(value="데이터를 입력한 뒤 분석하기를 눌러주세요.")

for label, var, col in [("제품 번호", product_var, 0), ("공정", stage_var, 2), ("작업시간(초)", time_var, 4)]:
    ttk.Label(input_frame, text=label).grid(row=0, column=col, sticky="w", padx=(0,7))
    ttk.Entry(input_frame, textvariable=var, width=14).grid(row=0, column=col+1, padx=(0,18), pady=4)

ttk.Label(input_frame, text="상태").grid(row=0, column=6, sticky="w", padx=(0,7))
ttk.Combobox(input_frame, textvariable=status_var, values=["정상","불량"], state="readonly", width=10).grid(row=0, column=7, padx=(0,18))

ttk.Label(input_frame, text="불량 원인").grid(row=1, column=0, sticky="w", pady=(8,0))
ttk.Entry(input_frame, textvariable=cause_var, width=14).grid(row=1, column=1, pady=(8,0), padx=(0,18))

buttons = ttk.Frame(input_frame)
buttons.grid(row=1, column=2, columnspan=6, sticky="e", pady=(8,0))
for text, command in [("기록 추가", add_record), ("선택 삭제", delete_selected), ("예시 데이터", load_example), ("전체 삭제", clear_all)]:
    ttk.Button(buttons, text=text, command=command).pack(side="left", padx=4)

table_frame = ttk.Frame(root)
table_frame.pack(fill="both", expand=True, padx=28, pady=(4, 6))
columns = ("제품", "공정", "시간", "상태", "원인")
table = ttk.Treeview(table_frame, columns=columns, show="headings")
for c, width in zip(columns, [90, 150, 130, 120, 220]):
    table.heading(c, text=c)
    table.column(c, width=width, anchor="center")
table.pack(side="left", fill="both", expand=True)
scroll = ttk.Scrollbar(table_frame, orient="vertical", command=table.yview)
scroll.pack(side="right", fill="y")
table.configure(yscrollcommand=scroll.set)

bottom = ttk.Frame(root, padding=(28, 4, 28, 22))
bottom.pack(fill="x")
ttk.Label(bottom, textvariable=count_text, background="#f7f8fa", foreground="#60666f").pack(anchor="w", pady=(0,6))
box = ttk.LabelFrame(bottom, text="  분석 결과  ", padding=12)
box.pack(fill="x")
ttk.Label(box, textvariable=result_text, justify="left", anchor="w").pack(fill="x")
ttk.Button(bottom, text="데이터 분석하기", command=analyze).pack(anchor="e", pady=(10,0))

root.mainloop()
