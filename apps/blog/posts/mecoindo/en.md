---
title: Five years at PT Mecoindo (Itron)
date: 2026-12-31
summary: From 2020 to 2025 I worked at PT Mecoindo, the Itron company in Indonesia. There I learned industrial-grade embedded - STM32MP151, STM32L562, LoRa, Zigbee, DLMS - and met the people behind it.
stack: C, STM32, LoRa, Zigbee, DLMS/COSEM, Python, OpenCV
---

From 2020 to 2025 I worked at **PT Mecoindo**, the **Itron** company in Indonesia. That is where I got to know the electricity meter: a device in almost every home that few people ever think about.

![My employee card](badge-tall.jpg)
![At the Research & Development room](rnd-tall.jpg)

## From lab exercises to industrial grade

I got to know embedded systems the way most students do: through lab exercises, then a final project. Turn on an LED, read a sensor, drive a motor. In the [soccer robots](soccer-robots/) I used the STM32F103, a simple chip that you can understand down to the registers. If the device worked at the demo, it was done.

At Mecoindo the question changed. It was no longer "does it work?" but "will it still work years from now, in a place I cannot get to?"

| At university | In industry |
|---|---|
| Works at the demo | Keeps working, with nobody watching |
| If it hangs, press reset | Has to recover by itself |
| There is always power | Power can fail in the middle of a write |
| A protocol of your own | A standard protocol, because it has to work with what others make |
| Tested once, by its maker | Tested again each time the code changes |

It is also where I met chips, radios and a protocol that I had not known at university.

### STM32MP151: a microcontroller meets Linux

The STM32MP151, of the STM32MP1 family, has two kinds of processor in one chip. The **Cortex-A7** runs Linux: network, files, applications. The **Cortex-M4** runs firmware like an ordinary microcontroller, for the work that has to be exactly on time. The new question is *who does what*, because Linux does not promise that a task runs at an exact microsecond.

### STM32L562: low power and secure

The STM32L562, of the STM32L5 family, has a **Cortex-M33** with **TrustZone**, and is designed for very low power. The life of a battery device depends on how long it can sleep. TrustZone divides the chip into a secure side and a normal side, so secret keys are kept apart from the application. The chip also has hardware of its own for AES encryption.

### LoRa and Zigbee: far, or many

**LoRa** reaches far, up to several kilometers, on little power. The price is speed: the data is small and slow. **Zigbee** has a short range, but its devices form an **RF mesh**: each node can pass on the messages of its neighbors, and when one node dies, the network finds another way. With both, a message can get lost, come late, or come twice, and the firmware has to be ready for that.

### DLMS: one language for all meters

A meter from one maker has to be readable by a system from another. That is what **DLMS/COSEM** is for, the communication standard for meters. Everything in the meter is an object with a code of its own: energy, voltage, clock, relay. It also sets who may read and change it, with authentication and encryption.

To see it at work, I made a [virtual meter](../virtual-meter/) where you can follow every DLMS frame in the browser.

## The test station

The work I most want to tell about is the **test station**, a machine that tests meter firmware automatically. I built its test system from scratch, and it has a post of its own: [bringing a test station for electricity meters to life](test-station/).

One part of it is a camera that reads the LCD of the meter. This video is from October 2023:

![Letters scroll over the LCD of a meter. The red boxes are the letters it found, and the blue letters are what it read](ocr.mp4)

It works in two steps. OpenCV separates the letters from the background and finds a box around each one. Then a TensorFlow model guesses which letter is in each box. At university my vision used only color filters; here I started to use a neural network.

## The people

What I remember most is not the machines but the people. Mecoindo was a place where I was accepted, and where we supported each other. I was lucky to be among so many good people.

That is also why it was not easy to leave. But I had to grow further, and in 2025 I moved on. These are my last photos with my friends there.

![Together in front of the office](team-outside-wide.jpg)
![In the testing area. On the right, meters mounted on a rack](team-lab-wide.jpg)

Thank you for everything, my friends.
