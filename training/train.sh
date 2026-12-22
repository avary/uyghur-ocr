#!/bin/bash
# Make a new model: ./train.sh FONT_FOLDER WIKIPEDIA_DUMP [LINES_PER_FONT] [ITERATIONS]
set -euo pipefail
cd "$(dirname "$0")"
FONTS=$1 DUMP=$2 LINES=${3:-150} ITERATIONS=${4:-16000}
mkdir -p work/out
[ -f work/ukij.traineddata ] || curl -fL -o work/ukij.traineddata https://raw.githubusercontent.com/gheyret/UyghurOCR/master/tessdata/ukij.traineddata
combine_tessdata -u work/ukij.traineddata work/ukij.
python3 sentences.py "$DUMP"
python3 plan.py "$FONTS" "$LINES"
node render.mjs "$FONTS"
python3 label.py
lstmtraining --continue_from work/ukij.lstm --traineddata work/ukij.traineddata \
  --train_listfile work/train.txt --eval_listfile work/check.txt --model_output work/out/m \
  --learning_rate 0.0005 --reset_learning_rate --max_iterations "$ITERATIONS" --target_error_rate 0.01
lstmtraining --stop_training --convert_to_int --continue_from work/out/m_checkpoint \
  --traineddata work/ukij.traineddata --model_output work/new.traineddata
echo "Compare: npm run bench -- --model training/work/new.traineddata"
