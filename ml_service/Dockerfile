FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY data ./data
COPY training ./training
COPY app ./app

RUN python training/prepare_dataset.py --input data/sample_receipts.jsonl --output-dir artifacts/splits \
 && python training/train_ner.py --data-dir artifacts/splits --output-dir artifacts/ner --epochs 5 --lr 0.05 \
 && python training/train_generic_map.py --seed data/brand_generic_seed.json --output-dir artifacts/generic_map

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
